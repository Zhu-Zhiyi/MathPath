"""MathPath 模型调用：用户明确选择 ChatGPT 登录或本机保存的 API 配置。"""

import json
import time

from openai import APIConnectionError, APITimeoutError, DefaultHttpxClient, OpenAI

from chatgpt_login import RESOURCE, LoginError, get_usable_session
from model_settings import GenerationConfig, resolve_generation_config

MODEL = "gpt-5.6-sol"
_SAFE_CODES = frozenset({
    "subscription_sharing_usage_limit_exceeded", "subscription_sharing_usage_unavailable",
    "subscription_sharing_not_enabled", "invalid_api_key", "incorrect_api_key", "authentication_error",
    "invalid_request_error", "model_not_found", "insufficient_quota", "rate_limit_exceeded",
    "context_length_exceeded", "unsupported_parameter", "invalid_json_schema", "server_error",
    "service_unavailable", "timeout", "connection_error", "unknown_error",
})


class ModelError(Exception):
    pass


class _GenerationMonitor:
    """Only counts/stages leave this object; never expose model reasoning."""
    def __init__(self, timeout, callback=None, cancel=None):
        self.started=time.monotonic();self.timeout=timeout;self.callback=callback;self.cancel=cancel
        self.characters=0;self.last=-1.;self.phase=None

    def update(self, phase='waiting', characters=0):
        elapsed=time.monotonic()-self.started
        if self.cancel is not None and self.cancel.is_set():raise ModelError('已停止后续生成，已完成内容保留。')
        if elapsed>self.timeout:raise ModelError('本段模型生成超过等待上限，已保留识别材料，可继续本段。')
        self.characters+=characters
        if self.callback and (phase!=self.phase or elapsed-self.last>=2):
            self.callback({'phase':phase,'elapsed_seconds':int(elapsed),'received_characters':self.characters})
            self.phase=phase;self.last=elapsed


def safe_error_code(value):
    return value if isinstance(value, str) and value in _SAFE_CODES else "unknown_error"


def response_error(code):
    code = safe_error_code(code)
    messages = {
        "subscription_sharing_usage_limit_exceeded": "ChatGPT 共享额度已达到限制，请稍后重试。",
        "subscription_sharing_usage_unavailable": "当前账号的 ChatGPT 额度暂时不可用。",
        "subscription_sharing_not_enabled": "当前授权未启用 ChatGPT 订阅使用权限。",
    }
    return ModelError(messages.get(code, "模型请求未完成，错误代码：" + code + "。"))


def _api_error(error=None, *, code=None):
    status = getattr(error, "status_code", None)
    status_text = f"HTTP {status}；" if type(status) is int and 100 <= status <= 599 else ""
    if code is None:
        code = getattr(error, "code", None)
    if isinstance(error, (TimeoutError, APITimeoutError)):
        code = "timeout"
    elif isinstance(error, APIConnectionError):
        code = "connection_error"
        types=[];cause=error
        for _ in range(6):
            if cause is None:break
            types.append(type(cause).__name__.lower());cause=cause.__cause__
        if any('ssl' in t or 'certificate' in t for t in types):
            return ModelError('模型连接的 TLS 验证或握手失败，请检查当前代理或证书。识别材料及成功片段已保留。')
        if any('protocol' in t or 'readerror' in t for t in types):
            return ModelError('模型生成期间连接被中断，未收到完整回答。识别材料及成功片段已保留，可继续本段。')
    return ModelError("当前模型服务请求失败。" + status_text + "错误代码：" + safe_error_code(code)
                      + "。请检查 API 地址、密钥、模型及输出方式后重试。")


def _schema_instructions(instructions, schema):
    if schema is None:
        return instructions
    schema_hint = ("只返回符合以下完整 JSON Schema 的 JSON 对象，不要使用 Markdown 代码块或附加说明：\n"
                   + json.dumps(schema, ensure_ascii=False))
    return (instructions + "\n\n" + schema_hint) if instructions else schema_hint


def _format(schema, mode):
    if mode == "prompt_only":
        return None
    if mode == "json_object":
        return {"type": "json_object"}
    if schema is None:
        return None
    return {"type": "json_schema", "name": "mathpath_output", "strict": True, "schema": schema}


def _consume_responses(stream, *, api=False, monitor=None):
    completed_response = None
    text_parts = {}
    for event in stream:
        event_type = getattr(event, "type", None)
        if monitor:
            delta=getattr(event,'delta','') if event_type=='response.output_text.delta' else ''
            monitor.update('answering' if event_type and event_type.startswith('response.output_text.') else 'waiting',len(delta))
        if event_type == "response.output_text.delta":
            key = (event.output_index, event.content_index)
            text_parts[key] = text_parts.get(key, "") + event.delta
        elif event_type == "response.output_text.done":
            key = (event.output_index, event.content_index)
            # done 替换 delta，避免拼接同一答案两次。
            text_parts[key] = event.text
        elif event_type == "response.completed":
            completed_response = event.response
        elif event_type == "response.failed":
            error = getattr(event.response, "error", None)
            code = getattr(error, "code", None)
            raise _api_error(code=code) if api else response_error(code)
        elif event_type == "response.incomplete":
            raise ModelError("模型返回了不完整结果，请检查输出限制后重试。")
        elif event_type in {"response.refusal.delta", "response.refusal.done"}:
            raise ModelError("模型拒绝了此次生成，请调整学习目标后重试。")
        elif event_type == "error":
            code = getattr(event, "code", None)
            raise _api_error(code=code) if api else response_error(code)
    if completed_response is None:
        raise ModelError("连接已结束，但没有收到生成完成事件。")
    if getattr(completed_response, "status", None) != "completed":
        raise ModelError("生成完成事件的响应状态异常。")
    if getattr(completed_response, "error", None):
        raise ModelError("模型服务返回了生成错误，请检查配置后重试。")
    final_output = getattr(completed_response, "output", None)
    if isinstance(final_output, list):
        for item in final_output:
            for content in getattr(item, "content", None) or []:
                if getattr(content, "type", None) == "refusal":
                    raise ModelError("模型拒绝了此次生成，请调整学习目标后重试。")
    output_text = getattr(completed_response, "output_text", None)
    text = output_text.strip() if isinstance(final_output, list) and isinstance(output_text, str) else ""
    if not text:
        text = "".join(text_parts[key] for key in sorted(text_parts)).strip()
    if not text:
        raise ModelError("生成已完成，但文本流和完成快照都没有可显示的文本。")
    return text


def _generate_chatgpt(prompt, configuration, instructions, json_schema, timeout_seconds=90,
                      max_output_tokens=None, monitor=None, reasoning_effort=None):
    session = get_usable_session()
    if not isinstance(session, dict) or not session.get("access_token"):
        raise ModelError("没有可用的 MathPath 登录记录，请先运行登录脚本。")
    if not {"resource.invoke", "chatgpt.tokens.use.direct"}.issubset(session.get("scopes", [])):
        raise ModelError("登录记录未启用 ChatGPT 订阅使用权限。")
    if session.get("expires_at", 0) <= time.time() + 5:
        raise ModelError("登录凭证已到期，请重新运行登录脚本，再进行此测试。")

    # 显式传入 OAuth token，不读取 OPENAI_API_KEY，不改变计费方式。
    with OpenAI(api_key=session["access_token"], base_url=RESOURCE, max_retries=0, timeout=timeout_seconds) as client:
        options = {}
        if max_output_tokens is not None:options['max_output_tokens']=max_output_tokens
        if reasoning_effort is not None:options['reasoning']={'effort':reasoning_effort}
        if instructions is not None:
            options["instructions"] = instructions
        if json_schema is not None:
            options["text"] = {"format": {"type": "json_schema", "name": "mathpath_graph",
                                          "strict": True, "schema": json_schema}}
        with client.responses.create(model=configuration.model, input=[{"role": "user", "content": prompt}],
                                     store=False, stream=True, **options) as stream:
            return _consume_responses(stream,monitor=monitor)


def _generate_api(prompt, configuration, instructions, json_schema, timeout_seconds=90,
                  stream_chat=False, max_output_tokens=None, monitor=None, reasoning_effort=None):
    # 禁止自动跟随重定向；同一调用失败也不重试、不换模型服务或请求格式。
    if not isinstance(configuration.api_key, str) or not configuration.api_key.strip():
        raise ModelError("使用 API 前，请在“模型 / API 设置”填写并保存该平台的 API 密钥。")
    try:
        with DefaultHttpxClient(follow_redirects=False) as transport:
            with OpenAI(api_key=configuration.api_key, base_url=configuration.base_url, max_retries=0,
                        timeout=timeout_seconds, http_client=transport, organization="", project="", admin_api_key="",
                        webhook_secret="", default_headers={"Authorization": "Bearer " + configuration.api_key}) as client:
                # 固定 SDK 会合并 OPENAI_CUSTOM_HEADERS；移除环境继承的认证/自定义头，
                # 只发送用户为这个明确端点保存的密钥。SDK 仍负责通常的请求头。
                client._custom_headers = {"Authorization": "Bearer " + configuration.api_key}
                mode = configuration.output_mode
                system_text = (_schema_instructions(instructions, json_schema)
                               if mode in {"json_object", "prompt_only"} else instructions)
                if mode == "json_object" and json_schema is None:
                    system_text = (system_text + "\n\n" if system_text else "") + "请只返回一个有效的 JSON 对象。"
                response_format = _format(json_schema, mode)
                if configuration.api_format == "chat_completions":
                    messages = []
                    if system_text is not None:
                        messages.append({"role": "system", "content": system_text})
                    messages.append({"role": "user", "content": prompt})
                    options = {}
                    if max_output_tokens is not None:options['max_tokens']=max_output_tokens
                    if reasoning_effort is not None:options['reasoning_effort']=reasoning_effort
                    if response_format is not None:
                        if mode == "json_schema":
                            options["response_format"] = {"type": "json_schema", "json_schema": {
                                key: value for key, value in response_format.items() if key != "type"}}
                        else:
                            options["response_format"] = response_format
                    if stream_chat:
                        parts=[];finish=None;characters=0
                        with client.chat.completions.create(model=configuration.model,messages=messages,stream=True,**options) as stream:
                            for chunk in stream:
                                if monitor:monitor.update('waiting' if monitor.phase in {None,'connecting'} else monitor.phase)
                                if getattr(chunk,'error',None):raise ModelError('模型服务返回生成错误，已有内容保留。')
                                for choice in getattr(chunk,'choices',[]) or []:
                                    delta=choice.delta
                                    if getattr(delta,'refusal',None):raise ModelError('模型拒绝了此次生成，请调整学习目标后重试。')
                                    content=getattr(delta,'content',None)
                                    if content is not None and not isinstance(content,str):raise ModelError('模型返回文本格式无效。')
                                    if content:parts.append(content);characters+=len(content)
                                    if characters>1024*1024:raise ModelError('本段模型回答过长，已停止接收。')
                                    if choice.finish_reason:finish=choice.finish_reason
                                    if monitor:monitor.update('answering' if content else 'thinking' if getattr(delta,'reasoning_content',None) else 'waiting',len(content or ''))
                        if finish!='stop':raise ModelError('模型回答未完整结束，可能达到输出上限或连接中断；已保留识别材料，可继续本段。')
                        text=''.join(parts).strip()
                        if not text:raise ModelError('模型未返回最终回答；思考过程不能作为课堂笔记。')
                        return text
                    response = client.chat.completions.create(model=configuration.model, messages=messages,stream=False, **options)
                    if getattr(response, "error", None):
                        raise ModelError("模型服务返回了生成错误，请检查配置后重试。")
                    choices = getattr(response, "choices", None)
                    if not isinstance(choices, list) or not choices:
                        raise ModelError("模型服务没有返回可显示的文本，请检查请求格式后重试。")
                    choice = choices[0]
                    message = getattr(choice, "message", None)
                    if getattr(message, "refusal", None):
                        raise ModelError("模型拒绝了此次生成，请调整学习目标后重试。")
                    if getattr(choice, "finish_reason", None) != "stop":
                        raise ModelError("模型返回了不完整结果，请检查输出限制后重试。")
                    content = getattr(message, "content", None)
                    if not isinstance(content, str) or not content.strip():
                        raise ModelError("模型服务没有返回可显示的文本，请检查请求格式后重试。")
                    return content.strip()
                options = {}
                if max_output_tokens is not None:options['max_output_tokens']=max_output_tokens
                if reasoning_effort is not None:options['reasoning']={'effort':reasoning_effort}
                if system_text is not None:
                    options["instructions"] = system_text
                if response_format is not None:
                    options["text"] = {"format": response_format}
                with client.responses.create(model=configuration.model, input=[{"role": "user", "content": prompt}],
                                             store=False, stream=True, **options) as stream:
                    return _consume_responses(stream, api=True, monitor=monitor)
    except ModelError:
        raise
    except Exception as error:
        raise _api_error(error) from None


def generate_text(prompt, model=None, *, instructions=None, json_schema=None, configuration=None, timeout_seconds=90,
                  stream_chat=False, max_output_tokens=None, on_progress=None, cancel_event=None, reasoning_effort=None):
    from appearance import generation_language
    language = generation_language()
    if language:
        instructions = (instructions + "\n\n" if instructions else "") + language
    if configuration is None:
        configuration = resolve_generation_config(default_model=MODEL, override_model=model)
    if not isinstance(configuration, GenerationConfig):
        raise ModelError("模型配置快照无效，请重新保存配置。")
    monitor=_GenerationMonitor(timeout_seconds,on_progress,cancel_event)
    monitor.update('connecting')
    if configuration.provider == "api":
        return _generate_api(prompt, configuration, instructions, json_schema, timeout_seconds=timeout_seconds,
                             stream_chat=stream_chat,max_output_tokens=max_output_tokens,monitor=monitor,reasoning_effort=reasoning_effort)
    if configuration.provider == "chatgpt":
        try:
            return _generate_chatgpt(prompt,configuration,instructions,json_schema,timeout_seconds=timeout_seconds,
                                     max_output_tokens=max_output_tokens,monitor=monitor,reasoning_effort=reasoning_effort)
        except ModelError:raise
        except LoginError as error:raise ModelError(str(error)) from None
        except Exception as error:raise _api_error(error) from None
    raise ModelError("模型服务选择无效，请重新保存配置。")

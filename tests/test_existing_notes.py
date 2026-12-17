import io
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from fastapi.testclient import TestClient
from pypdf import PdfWriter

import main
import existing_notes as notes
import canvas_companion as companion


class CourseNotesTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base=Path(self.tmp.name)/'notes'
        self.base.mkdir()
        env=patch.dict(os.environ,{'MATHPATH_DATA_DIR':self.tmp.name,'MATHPATH_NOTES_DEFAULT_DIR':str(self.base)})
        env.start();self.addCleanup(env.stop)
        self.c=TestClient(main.app,base_url='http://127.0.0.1')
        self.addCleanup(self.c.close)

    def test_class_date_prefers_course_and_class_times_over_file_age(self):
        from dated_notes import lookup_day
        (self.base/'2026-11-18_08-00_09-00_代数拓扑.md').write_text('Coverings',encoding='utf8')
        (self.base/'2026-11-18_线性代数.md').write_text('other course',encoding='utf8')
        (self.base/'old.md').write_text('课程: 代数拓扑\n上课日期: 2026-10-21',encoding='utf8')
        with patch.object(notes,'model_value',side_effect=AssertionError('metadata is sufficient')):
            found=lookup_day('Algebraic Topology','2026-11-18')['notes']
        self.assertEqual(len(found),1)
        self.assertEqual(found[0]['times'],['08:00'])

    def test_ambiguous_date_requires_locatable_lecture_evidence(self):
        from dated_notes import lookup_day
        (self.base/'notes.md').write_text('课程: 代数拓扑\n本次讲授时间为 2026年11月18日。',encoding='utf8')
        (self.base/'handout.md').write_text('课程: 代数拓扑\n作业截止于 2026年11月18日。',encoding='utf8')
        def choose(payload,*args):
            return {'matches':[{'id':key,'quote':'本次讲授时间为 2026年11月18日。'} for key in payload['notes']]}
        with patch.object(notes,'model_value',side_effect=choose) as model:
            matches=lookup_day('代数拓扑','2026-11-18')['notes']
        self.assertEqual([r['title'] for r in matches],['notes'])
        model.assert_called_once()

    def test_algorithm_replay_finds_and_opens_dated_export_in_english_folder(self):
        from dated_notes import lookup_day
        external=Path(self.tmp.name)/'notebook'
        directory=external/'Algorithms'
        directory.mkdir(parents=True)
        stem='2026-11-04_算法设计与分析_BFS最短路与DFS的结构'
        (directory/(stem+'.tex')).write_text('BFS 与 DFS 的课堂证明',encoding='utf8')
        (directory/(stem+'.pdf')).write_bytes(b'companion')
        (directory/'2026-11-11_算法设计与分析_拓扑排序.tex').write_text('下一周',encoding='utf8')
        (directory/'练习.md').write_text('作业截止日是 2026-11-04。',encoding='utf8')
        self.c.post('/notes/library/folders',json={'course':'','directory':str(external)}).raise_for_status()
        with patch.object(notes,'model_value',side_effect=AssertionError('explicit lecture date is sufficient')):
            for name in ['算法','算法设计与分析','Algorithms','算法设计与分析（2026秋）','Design and Analysis of Algorithms']:
                with self.subTest(name=name):
                    found=lookup_day(name,'2026-11-04')['notes']
                    self.assertEqual([r['title'] for r in found],[stem])
                    self.assertEqual(found[0]['formats'],['tex','pdf'])
                    self.assertIn('DFS',notes.course_preview(found[0]['id'],name)['text'])
        self.assertEqual(notes.course_notes('随机算法')['total'],0)

    def test_dated_filename_course_is_searchable_without_overriding_explicit_association(self):
        directory=self.base/'Mathematical Logic'
        directory.mkdir()
        (directory/'2026-11-04_09-00_10-00_数理逻辑_代数拓扑.md').write_text('原件',encoding='utf8')
        ident=notes.course_notes('数理逻辑')['notes'][0]['id']
        self.assertEqual(notes.course_notes('Mathematical Logic')['notes'][0]['id'],ident)
        self.assertEqual(notes.course_notes('代数拓扑')['total'],0)
        self.c.post('/notes/library/'+ident+'/course',json={'course':'专题讨论'}).raise_for_status()
        self.assertEqual(notes.course_notes('数理逻辑')['total'],0)
        self.assertEqual(notes.course_notes('Mathematical Logic')['total'],0)
        self.assertEqual(notes.course_notes('专题讨论')['notes'][0]['id'],ident)

    def test_link_existing_folder_new_files_and_language_match(self):
        ext=Path(self.tmp.name)/'Algebraic Topology'
        ext.mkdir()
        resp=self.c.post('/notes/library/folders',json={'course':'','directory':str(ext)})
        self.assertEqual(resp.status_code,200,resp.text)
        p=ext/'Covering spaces.md'
        p.write_text('Lift a path.',encoding='utf-8')
        found=notes.course_notes('代数拓扑')
        self.assertEqual(found['total'],1)
        row=found['notes'][0];ident=row['id']
        p.write_text('Lift another path.',encoding='utf-8')
        self.assertIn('another',notes.course_preview(ident,'代数拓扑')['text'])
        self.assertEqual(notes.course_notes('点集拓扑')['total'],0)
        self.c.post('/notes/library/unlink',json={'course':'','directory':str(ext)}).raise_for_status()
        self.assertEqual(notes.course_notes('代数拓扑')['total'],0)
        self.assertTrue(p.exists())

    def test_import_deduplicate_and_reassign_without_overwriting(self):
        def put(raw):
            r=self.c.post('/notes/library/import',params={'name':'第1讲.md','course':'代数几何'},content=raw)
            self.assertEqual(r.status_code,200,r.text);return r.json()['id']
        a=put(b'first'),put(b'first')
        self.assertEqual(*a)
        b=put(b'a different file')
        self.assertNotEqual(a[0],b)
        self.assertEqual(self.c.get('/notes/library/'+a[0]+'/read').json()['text'],'first')
        self.c.post('/notes/library/'+b+'/course',json={'course':'交换代数'}).raise_for_status()
        self.assertEqual(notes.course_notes('代数几何')['total'],1)
        self.assertEqual(notes.course_notes('交换代数')['total'],1)
        self.assertEqual(self.c.post('/notes/library/import',params={'name':'../bad.txt'},content=b'x').status_code,422)
        self.assertEqual(self.c.get('/canvas-bridge/course-notes?course=a').status_code,403)

    def test_note_sources_math_word_pdf_and_question(self):
        document=io.BytesIO()
        with ZipFile(document,'w') as z:
            z.writestr('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:p><w:r><w:t>Ratio </w:t></w:r><m:oMath><m:f><m:num><m:t>a</m:t></m:num><m:den><m:t>b</m:t></m:den></m:f></m:oMath></w:p></w:document>')
        (self.base/'ratio.docx').write_bytes(document.getvalue())
        pdf=PdfWriter();pdf.add_blank_page(200,200);pdf.write(self.base/'ratio.pdf')
        listing=self.c.get('/notes/library/list').json()['notes']
        self.assertEqual(len(listing),1)
        ident=listing[0]['id']
        self.assertEqual(notes.read(ident)['text'],r'Ratio $\frac{a}{b}$')
        self.assertTrue(self.c.get('/notes/library/'+ident+'/pdf').content.startswith(b'%PDF'))
        with patch.object(notes,'model_value',return_value={'answer':'An explanation','quote':'Ratio'}):
            self.assertEqual(self.c.post('/notes/library/'+ident+'/ask',json={'question':'Explain the formula.'}).json()['quote'],'Ratio')

    def test_course_tag_and_grounding_in_plugin_chat(self):
        path=self.base/'Week 1.md';path.write_text('---\ncourse: Algebraic Topology\n---\nA path lifts.',encoding='utf-8')
        ident=notes.course_notes('代数拓扑')['notes'][0]['id']
        data=companion.AskInput(question='Why?',time=2,note={'course':'代数拓扑','id':ident})
        with patch.object(companion,'context',return_value={'source_time':2}),patch.object(companion,'model_value',return_value={'answer':'OK','theorems':[]}) as model,patch.object(companion.memory,'remember'):
            companion.ask(data)
        self.assertIn('A path lifts.',model.call_args.args[0]['context']['selected_course_note']['excerpt'])

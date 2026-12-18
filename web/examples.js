// The same eight model-written development prompts reported in the paper.
// These are for inspection, not part of the transfer set or user feedback.
(function (root) {
  'use strict';
  const claims=['两点的圆周距离决定了这条边的颜色。','这个候选中不存在全红的五点组。',
    '这个候选中存在全蓝的五点组。','考察循环染色，无法排除其他类型的染色。'];
  const prompts=[
    ['请核查两点的圆周距离是否直接决定了这条边的颜色。','任意一对顶点沿环相隔的步数，是否直接定下连线着色？'],
    ['需要确认这个候选中是否确实不存在全红的五点组。','当前方案里是不是找不出五个彼此两两连红线的顶点？'],
    ['请核对这个候选中是否真的存在全蓝的五点组。','该构造里能否挑出五个两两之间全是蓝边的顶点？'],
    ['只考察循环染色时，确实无法排除其他类型的染色吗？','只查旋转对称的涂色方案，是否仍不能否决其余涂色方式？']
  ];
  const data={claims,prompts};
  if(typeof module==='object'&&module.exports) module.exports=data;
  else root.MathPathExamples=data;
})(globalThis);

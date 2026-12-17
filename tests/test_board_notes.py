import base64
import struct
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import board_notes as board


class BoardTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder=Path(temp.name)
        for p in (patch.object(board.research_memory,'root',return_value=self.folder),
                  patch.object(board.note_service,'settings',return_value={'directory':str(self.folder/'notes')})):
            p.start();self.addCleanup(p.stop)
        self.lesson=dict(course='数学分析',day='2026-11-18',start='09:00',source='a'*64)
        header=b'\xff\xd8\xff\xc0'+struct.pack('>HBHH',11,8,80,120)+bytes(4)+b'\xff\xd9'
        self.image=base64.b64encode(header).decode()

    def test_capture_question_graph_export_and_retry(self):
        first=board.capture(board.Capture(**self.lesson,jpeg=self.image,second=30))
        self.assertEqual(first,board.capture(board.Capture(**self.lesson,jpeg=self.image,second=30)))
        reference=board.Entry(**self.lesson,id=first['id'])
        with patch.object(board,'read_image',return_value={'title':'连续性','body':'设 $f$ 连续。','uncertainty':'','links':[]}):
            self.assertEqual(board.process(reference)['status'],'done')
        self.assertEqual(board.original(reference)['jpeg'],self.image)
        q=board.Question(**self.lesson,question='为什么需要这个条件？',request_id=uuid4(),focus=first['id'])
        second=board.question(q)
        self.assertEqual(second,board.question(q))
        query=board.Entry(**self.lesson,id=second['id'])
        with patch.object(board,'answer',side_effect=ValueError('暂时失败')):
            self.assertEqual(board.process(query)['status'],'failed')
        with patch.object(board,'answer',return_value={'title':'条件','body':'考虑反例。','uncertainty':'','links':[{'id':first['id'],'reason':'引用这个条件'},{'id':'f'*64,'reason':'不存在'}]}):
            row=board.process(query)
        self.assertEqual(row['focus'],first['id'])
        self.assertEqual([e['id'] for e in row['links']],[first['id']])
        lesson=board.Lesson(**self.lesson)
        self.assertEqual(board.save(lesson),board.save(lesson))
        p=next((self.folder/'notes').rglob('*.md'))
        content=p.read_text(encoding='utf8')
        for text in ['上课日期: 2026-11-18','为什么需要这个条件？','考虑反例。','设 $f$ 连续。']:self.assertIn(text,content)
        p.write_text('手写补充',encoding='utf8');board.save(lesson)
        self.assertEqual(p.read_text(encoding='utf8'),'手写补充')
        self.assertEqual(board.listing(board.Page(**(self.lesson|{'day':'2026-11-19'})))['items'],[])

    def test_rejects_invalid_image(self):
        with self.assertRaises(board.HTTPException):
            board.capture(board.Capture(**self.lesson,jpeg='a'*32))

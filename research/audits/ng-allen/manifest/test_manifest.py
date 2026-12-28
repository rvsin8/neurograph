import gzip
import json
from pathlib import Path
import shutil
import tempfile
import unittest

from validate import ROOT, build


class TestInventory(unittest.TestCase):
    def test_missing_lif(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for folder in ('research/pilot', 'public/pilot'):
                shutil.copytree(ROOT/folder, root/folder)
            path = root/'public/pilot/322489543.json.gz'
            rows = json.loads(gzip.decompress(path.read_bytes()))
            del rows[0]['predictions']['lif']
            path.write_bytes(gzip.compress(json.dumps(rows).encode()))
            with self.assertRaisesRegex(ValueError, 'model pairs'):
                build(root)


if __name__ == '__main__':
    unittest.main()

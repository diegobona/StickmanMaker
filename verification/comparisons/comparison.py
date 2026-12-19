"""Side by side from the encoded files. No changes to the scenes."""
import sys
from pathlib import Path
base=Path(__file__).resolve().parent
sys.path.insert(0,str(base.parent/'props'))
from compare import compare
compare(base,base.parent/'roles'/'after',[
    ('k1',1,2,'Two spoons, two materials'),
    ('k1',5,6,'Temperature and heat transfer'),
    ('k2',4,6,'Loading a balance'),
    ('k2',7,9,'Mass and weight'),
    ('p2',8,8,'A matching pair of positions'),
],cover=1.65)

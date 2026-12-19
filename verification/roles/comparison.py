"""Editorial cuts only. Compare fully encoded output to the last approved version."""
import sys
from pathlib import Path
base=Path(__file__).resolve().parent
sys.path.insert(0,str(base.parent/'props'))
from compare import compare
compare(base,base.parent/'props'/'after',[
    ('w1',3,5,'Who raises a hand and points?'),
    ('w2',1,2,'Reading a message'),
    ('w2',6,6,'A private thought'),
    ('w2',7,8,'Passing the notebook'),
    ('s2',4,5,'Knocking and answering'),
    ('s1',2,4,'Picking up and carrying'),
],cover=1.55)

"""Stage an optional local-only test voice. Expose the model's existing duration predictions."""
import hashlib
from pathlib import Path
import sys
try:
    from onnx_ml_pb2 import ModelProto
except ImportError:
    from onnx.onnx_ml_pb2 import ModelProto

target=Path(__file__).resolve().parent / "local-voice"
target.mkdir(exist_ok=True)
source=Path(sys.argv[1])
def checked(name, expected):
    data=(source/name).read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("Unexpected model version: "+name)
    return data
m=ModelProto.FromString(checked("kokoro-v1.0.int8.onnx","6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb"))
dur=next(n.input[0] for n in m.graph.node if n.name=="/encoder/CumSum")
assert dur=="/encoder/Gather_output_0"
m.graph.node.add(op_type="Identity",input=[dur],output=["duration"])
output=m.graph.output.add(name="duration")
output.type.tensor_type.elem_type=7
output.type.tensor_type.shape.dim.add(dim_param="sequence_length")
(target/"model.onnx").write_bytes(m.SerializeToString())
(target/"voices.bin").write_bytes(checked("voices-v1.0.bin","bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"))
print("Local voice ready")

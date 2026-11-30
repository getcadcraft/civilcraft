# prints the number of validation errors IfcOpenShell finds in one IFC file (the tests compare a file with its converted copy)
import sys, ifcopenshell, ifcopenshell.validate as v
f = ifcopenshell.open(sys.argv[1]); lg = v.json_logger(); v.validate(f, lg, express_rules=False)
print(sum(1 for s in lg.statements if str(s.get('level')).upper().endswith('ERROR')))

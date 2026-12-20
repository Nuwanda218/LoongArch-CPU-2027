import json, os, sys, re

DIR = sys.argv[1]
def load(name):
    with open(os.path.join(DIR, name), encoding="utf-8") as f:
        return json.load(f)

comps_doc = load("components.json")
conns_doc = load("connections.json")
ctrl_doc = load("control_signals.json")
pipe_doc = load("pipeline_registers.json")
inst_doc = load("instructions.json")
impl_doc = load("implementation.json")

errors = []
warnings = []

comps = {c["id"]: c for c in comps_doc["components"]}
if len(comps) != len(comps_doc["components"]):
    errors.append("duplicate component id")

ports = {}
port_owner = {}
for c in comps_doc["components"]:
    for p in c["ports"]:
        pid = p["id"]
        if pid in ports:
            errors.append(f"duplicate port id {pid}")
        ports[pid] = p
        port_owner[pid] = c["id"]
        if p["direction"] not in ("input", "output"):
            errors.append(f"bad direction {pid}")

conns = {}
incoming = {}
outgoing = {}
for l in conns_doc["connections"]:
    lid = l["id"]
    if lid in conns:
        errors.append(f"duplicate connection id {lid}")
    conns[lid] = l
    s, t = l["source"], l["target"]
    spid = f'{s["component"]}.{s["port"]}'
    tpid = f'{t["component"]}.{t["port"]}'
    for pid, role in ((spid, "source"), (tpid, "target")):
        if s["component"] not in comps:
            errors.append(f"{lid}: unknown component {s['component']}")
        if t["component"] not in comps:
            errors.append(f"{lid}: unknown component {t['component']}")
        if pid not in ports:
            errors.append(f"{lid}: unknown port {pid}")
    if spid in ports and ports[spid]["direction"] != "output":
        errors.append(f"{lid}: source port {spid} is not output")
    if tpid in ports and ports[tpid]["direction"] != "input":
        errors.append(f"{lid}: target port {tpid} is not input")
    outgoing.setdefault(spid, []).append(lid)
    incoming.setdefault(tpid, []).append(lid)

    # width check
    def eff(pid, slice_str):
        w = ports[pid]["width"] if pid in ports else None
        if not slice_str:
            return w
        m = re.fullmatch(r"\[(\d+):(\d+)\]", slice_str)
        if not m:
            errors.append(f"{lid}: bad slice {slice_str}")
            return None
        hi, lo = int(m.group(1)), int(m.group(2))
        return hi - lo + 1
    sw = eff(spid, l.get("source_slice"))
    tw = eff(tpid, l.get("target_slice"))
    if sw is not None and tw is not None and (sw != tw or sw != l["width"]):
        errors.append(f"{lid}: width mismatch src={sw} dst={tw} declared={l['width']}")

for c in comps_doc["components"]:
    for p in c["ports"]:
        pid = p["id"]
        if p["direction"] == "input":
            ins = incoming.get(pid, [])
            if len(ins) != 1:
                errors.append(f"input port {pid} has {len(ins)} incoming connections (expected 1)")
        else:
            outs = outgoing.get(pid, [])
            if not outs and not p.get("observability_only"):
                errors.append(f"output port {pid} has no outgoing connection")

# instruction references
inst_ids = set()
for i in inst_doc["instructions"]:
    if i["id"] in inst_ids:
        errors.append(f"duplicate instruction id {i['id']}")
    inst_ids.add(i["id"])
    for st in i["stages"]:
        if len(st["components"]) != len(set(st["components"])):
            errors.append(f"{i['id']}/{st['stage']}: duplicate component reference")
        if len(st["connections"]) != len(set(st["connections"])):
            errors.append(f"{i['id']}/{st['stage']}: duplicate connection reference")
        for cid in st["components"]:
            if cid not in comps:
                errors.append(f"{i['id']}/{st['stage']}: unknown component {cid}")
        for lid in st["connections"]:
            if lid not in conns:
                errors.append(f"{i['id']}/{st['stage']}: unknown connection {lid}")
        for lid in st["connections"]:
            # stage consistency: connection must touch at least one component of the stage
            l = conns[lid]
            if l["source"]["component"] not in st["components"] and l["target"]["component"] not in st["components"]:
                warnings.append(f"{i['id']}/{st['stage']}: connection {lid} touches no listed component")
    for cp in i["conditional_paths"]:
        if len(cp["connections"]) != len(set(cp["connections"])):
            errors.append(f"{i['id']}/{cp['id']}: duplicate connection reference")
        for lid in cp["connections"]:
            if lid not in conns:
                errors.append(f"{i['id']}/{cp['id']}: unknown connection {lid}")
    # canonical word check
    enc = i["encoding"]
    if enc.get("canonical_word"):
        w = int(enc["canonical_word"], 16)
        m = int(enc["mask"], 16)
        mt = int(enc["match"], 16)
        if (w & m) != mt:
            errors.append(f"{i['id']}: canonical word {hex(w)} & {hex(m)} = {hex(w & m)} != {mt}")

# control matrix cross-check
matrix = {r["instruction"]: r for r in ctrl_doc["instruction_matrix"]}
if set(matrix) != inst_ids:
    errors.append(f"control matrix ids != instruction ids: missing {inst_ids - set(matrix)}, extra {set(matrix) - inst_ids}")
for i in inst_doc["instructions"]:
    row = matrix.get(i["id"])
    if row:
        for k, v in i["control"].items():
            if row.get(k) != v:
                errors.append(f"{i['id']}: control.{k} instruction={v} matrix={row.get(k)}")

# control signal ports
for sig in ctrl_doc["signals"]:
    prod = sig["producer"]
    pid = f'{prod["component"]}.{prod["port"]}'
    if pid not in ports:
        errors.append(f"signal {sig['id']}: unknown producer port {pid}")
    elif ports[pid]["direction"] != "output":
        errors.append(f"signal {sig['id']}: producer {pid} not output")
    for con in sig["consumers"]:
        cpid = f'{con["component"]}.{con["port"]}'
        if cpid not in ports:
            errors.append(f"signal {sig['id']}: unknown consumer port {cpid}")
        elif ports[cpid]["direction"] != "input":
            errors.append(f"signal {sig['id']}: consumer {cpid} not input")
for sig in ctrl_doc["derived_signals"]:
    prod = sig["producer"]
    pid = f'{prod["component"]}.{prod["port"]}'
    if pid not in ports:
        errors.append(f"derived {sig['id']}: unknown producer {pid}")
    for con in sig["consumers"]:
        cpid = f'{con["component"]}.{con["port"]}'
        if cpid not in ports:
            errors.append(f"derived {sig['id']}: unknown consumer {cpid}")

# pipeline registers
for r in pipe_doc["registers"]:
    if r["id"] not in comps:
        errors.append(f"pipeline register {r['id']} not in components")
    else:
        comp_ports = {p["name"]: p["width"] for p in comps[r["id"]]["ports"]}
        alias = {}
        for n, w in comp_ports.items():
            if n.startswith("in_"):
                alias[n[3:]] = w
            elif n.startswith("out_"):
                alias[n[4:]] = w
        for f in r["fields"]:
            if f["name"] not in comp_ports and f["name"] not in alias:
                errors.append(f"{r['id']}: field {f['name']} has no matching port")
            else:
                w = comp_ports.get(f["name"], alias.get(f["name"]))
                if w != f["width"]:
                    errors.append(f"{r['id']}.{f['name']}: field width {f['width']} != port width {w}")

# required instruction set
REQUIRED = {"add_w","or","xor","sll_w","addi_w","andi","ori","sltui","lu12i_w",
            "pcaddu12i","ld_b","ld_w","st_b","st_w","beq","bne","bgeu","trap"}
if inst_ids != REQUIRED:
    errors.append(f"instruction set mismatch: missing {REQUIRED - inst_ids}, extra {inst_ids - REQUIRED}")

print("components:", len(comps))
print("ports:", len(ports))
print("connections:", len(conns))
print("instructions:", len(inst_ids))
print("control signals:", len(ctrl_doc["signals"]) + len(ctrl_doc["derived_signals"]))
print("pipeline registers:", len(pipe_doc["registers"]))
print("errors:", len(errors))
for e in errors:
    print("  ERROR", e)
print("warnings:", len(warnings))
for w in warnings[:40]:
    print("  WARN", w)
sys.exit(1 if errors else 0)

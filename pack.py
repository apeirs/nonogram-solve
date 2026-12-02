#!/usr/bin/env python3
"""Pack the readable main.ts into the entry: drop imports/comments/indentation, shorten names, brotli -> z.
Usage: python3 pack.py <readable main.ts> <out dir>   (writes <out>/main.ts stub and <out>/z)"""
import re, subprocess, sys
s = open(sys.argv[1]).read()
s = s.replace("import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';\nimport { join } from 'node:path';\n", "")
s = re.sub(r"(?<![\w.])join\(([^()]*?)\)", lambda m: "`" + "/".join("${" + a.strip() + "}" if not a.strip().startswith("'") else a.strip()[1:-1] for a in m.group(1).split(",")) + "`", s)
for fn in ("mkdirSync", "readdirSync", "readFileSync", "writeFileSync"):
    s = re.sub(r"(?<![\w.])" + fn + r"\(", "f." + fn + "(", s)
s = "\n".join(re.sub(r"\s+//[^'`\"]*$", "", t.strip()) for t in s.split("\n") if t.strip() and not t.strip().startswith("//")) + "\n"
s = re.sub(r"\bconst\b", "let", s)
ren = {'stack': 'sk', 'clues': 'cl', 'changed': 'ch', 'fixed': 'fx', 'trail': 'tr', 'puzzles': 'pz', 'stamp': 'sm', 'best': 'be', 'budget': 'bu', 'clearq': 'cq', 'touch': 'to', 'sweep': 'sw', 'cells': 'ce0', 'left': 'lf', 'rows': 'rw', 'solve': 'sv', 'probe': 'pb', 'share': 'sh', 'prop': 'pp', 'late': 'la', 'line': 'li', 'push': 'pu', 'undo': 'un', 'len': 'le'}
for a, b in ren.items():
    assert not re.search(r"(?<![\w.$])" + b + r"\b", s), b
    s = re.sub(r"(?<![\w.$])" + a + r"\b", b, s)
s = s.replace("p.clues", "p.cl")
out = sys.argv[2]
subprocess.run(["node", "-e", "const z=require('zlib'),fs=require('fs');fs.writeFileSync(process.argv[2],z.brotliCompressSync(Buffer.from(process.argv[1]),{params:{[z.constants.BROTLI_PARAM_QUALITY]:11,[z.constants.BROTLI_PARAM_LGWIN]:24}}))", s, out + "/z"], check=True)
open(out + "/main.ts", "w").write("import*as f from'node:fs';import{brotliDecompressSync as d}from'node:zlib';new Function('f',d(f.readFileSync(new URL('z',import.meta.url)))+'')(f)")

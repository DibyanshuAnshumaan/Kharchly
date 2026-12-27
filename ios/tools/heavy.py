"""Sums up what `sample` saw on the app's main thread: which functions were running, counting what they called."""
import collections, re, sys
total = 0; mine = collections.Counter(); all_ = collections.Counter(); leaf = collections.Counter(); stack = []; on = False
def close(to):
    while len(stack) > to:
        depth, n, name, lib, below = stack.pop()
        if n - below > 0: leaf[f"{name[:110]} ({lib})"] += n - below
def lines():
    for path in sys.argv[1:]: yield from open(path, errors="replace")
for line in lines():
    if re.match(r"\s+\d+ Thread_", line): close(0); on = "main-thread" in line or "com.apple.main-thread" in line; total += int(line.split()[0]) if on else 0; continue
    if line.startswith("Total number"): close(0); on = False
    m = re.match(r"^([\s+!:|]*)(\d+) (.+?)  \(in (.+?)\)", line)
    if not on or not m: continue
    depth, n, name, lib = len(m[1]), int(m[2]), m[3], m[4]
    k = len(stack)
    while k and stack[k - 1][0] >= depth: k -= 1
    close(k)
    if stack: stack[-1][4] += n
    key = f"{name[:150]} ({lib})"
    if not any(s[2] == name for s in stack): (mine if "Kharchly" in lib else all_)[key] += n
    stack.append([depth, n, name, lib, 0])
close(0)
print("SEEN main thread samples", total)
for title, c, k in (("mine", mine, 45), ("system", all_, 70), ("itself", leaf, 25)):
    for name, n in c.most_common(k): print(f"SEEN {title} {n} {name}")

---
'typed-natural-query': patch
---

Compile pipeline filters once per prepared query instead of interpreting them for every row, and look up `in` lists by set membership. Results, evaluation order, and errors are unchanged.

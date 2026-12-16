---
'typed-natural-query': minor
---

Add `or` to pipeline filters. `and` binds more tightly than `or`, and parentheses select the other grouping. Each `or` branch unions its narrowed rows. An optional branch that may be skipped matches every row. `and` and `or` continue the preceding where stage and cannot follow select, order by, or group by.

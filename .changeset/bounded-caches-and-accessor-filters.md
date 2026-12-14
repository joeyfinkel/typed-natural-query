---
'typed-natural-query': patch
---

Read inherited parameter getters instead of silently omitting optional filters. Limit definition, standalone binding, and registry parse caches to 256 expressions each, evicting the least recently used expression when full.

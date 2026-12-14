---
'typed-natural-query': patch
---

Move query definitions, collection bindings, and registry execution into internal classes that own their sources and parse caches. Applications continue using the existing factories and callable query API.

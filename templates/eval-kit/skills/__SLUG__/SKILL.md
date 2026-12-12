---
name: __SLUG__
description: >-
  __JOB__ Use when the user wants to test an agent, prompt or AI feature against this kit's cases.
---

# __NAME__

1. Ask the user for the command that runs the system under test. It must read one input on stdin and print its answer, for example `claude -p` or `node my-feature.mjs`.
2. Run `node <this skill's directory>/scripts/run.mjs --cmd "<command>"`.
3. Show the user the results table. For each failed case, explain in one line what the output got wrong.
4. Do not edit the cases to make them pass.

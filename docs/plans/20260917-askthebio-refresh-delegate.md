# Cursor review loop

Every implementation unit in this effort ends with this loop. The unit is not done until the reviewer is satisfied.

Launcher: `DELEGATE=~/dotfiles/agent-skills/delegate/scripts/delegate.sh`  
Repo: `/Users/diego/code/dg/askthebio`  
Executor: `cursor` (read-only review). Continuation: `-c` on the same executor and workspace.

Do not start a fresh Cursor worker to “fix” a review; apply fixes in this session, then `-c`.

## Packet

```bash
DELEGATE=~/dotfiles/agent-skills/delegate/scripts/delegate.sh
REPO=/Users/diego/code/dg/askthebio

"$DELEGATE" -e cursor -r -d "$REPO" <<'EOF'
ROLE
investigate

OBJECTIVE
Review unit NN titled "<unit title>" against its plan file.
Acceptance: the change matches the plan, keeps 90% of the value at 10% of the complexity, has no verbose comments, does not regress the tests the plan names, and does not touch files outside the unit's ownership.
If the work is not acceptable, STATUS must be partial and FINDINGS must be a concrete correction checklist.

OWNERSHIP
Allowed to change: NONE
Must NOT touch: anything
Preserve all unrelated changes.

METHOD & CONSTRAINTS
- Read the unit plan and the masterplan Notes.
- Inspect the git diff for this unit only.
- Run the unit's verification commands when they are cheap and local. Do not recrawl, upload, or deploy.
- Support claims with command output.

VERIFICATION
- Command: the unit's listed verification commands
  Expected: reviewer has either run them or explained why they could not

RETURN
STATUS: complete | partial | blocked
EVIDENCE: commands and exit codes
FINDINGS / CHANGES: pass/fail against the plan
DECISIONS: none
GAPS / BLOCKERS: missing evidence or required corrections
EOF
```

Replace `NN` and `<unit title>` with the current unit. After a `partial` report, fix the checklist, then:

```bash
"$DELEGATE" -e cursor -c -r -d "$REPO" <<'EOF'
ROLE
investigate

OBJECTIVE
Re-review the corrections for unit NN. Same acceptance as the previous packet.

OWNERSHIP
Allowed to change: NONE
Must NOT touch: anything
Preserve all unrelated changes.

METHOD & CONSTRAINTS
- Diff since the last review. Confirm each previous FINDING is fixed or explicitly waived with a reason that matches the plan.
- Re-run cheap local verification.

VERIFICATION
- Command: the unit's listed verification commands
  Expected: green, or a documented leftover that the plan already allowed

RETURN
STATUS: complete | partial | blocked
EVIDENCE: commands and exit codes
FINDINGS / CHANGES: remaining issues, or none
DECISIONS: none
GAPS / BLOCKERS: none if complete
EOF
```

Repeat `-c` until STATUS is `complete`. A transport exit 0 is not enough; read STATUS.

## Design-only reviews

If a unit asks for a design review before coding (conversation unit), run the same loop with OBJECTIVE focused on the design in the plan plus any new types/APIs the implementer added, and with no requirement to inspect a feature diff that does not exist yet.

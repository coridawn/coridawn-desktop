# Rollback Instructions (`docs/merge/ROLLBACK.md`)

**Created**: 2026-11-02  
**Role**: Release Engineer  
**Policy**: Owner-only. Antigravity/agent never runs this command.

---

## 1. Safety Net Artifacts

1. **Git Backup Tag**:
   - Tag: `backup/main-pre-merge-20261102`
   - Target Commit: `7c93aeb8e0c8c123a2acfd99e0baec6e22f10c04` (tip of `main`)

2. **Complete Git Bundle**:
   - Location: `../indisoftpro-pre-merge-20261102.bundle` (created via `git bundle create ../indisoftpro-pre-merge-20261102.bundle --all`)
   - Contains all refs, branches, and tags prior to merge operations.

---

## 2. One-Line Owner-Only Rollback Command

If at any point the repository owner requires full reversion to the pre-merge state:

```bash
git checkout main && git reset --hard backup/main-pre-merge-20261102
```

> [!CAUTION]
> **Agent Execution Forbidden**: Under Rule H1 and Step 2.1, the automated agent must **never** execute this command. This procedure is strictly reserved for human repository owner recovery if desired.

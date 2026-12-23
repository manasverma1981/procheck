# PROC CHECK change log

Every change to the AI model, prompts, verdict rules or reference data is recorded here.
A model change is a control change: record it, run the planted-error test pack and the
self-test, and keep the manual fallback ready before release.

## Model record

| Date | Model | Reason | Tested before release | Approved by |
|---|---|---|---|---|
| Before Dec 2026 | claude-sonnet-4-5 (hard-coded in the browser) | Original build | No formal test | Owner |
| 30 Nov 2026 | claude-sonnet-4-5 retired by vendor | Vendor deprecation; not noticed. All AI checks failed until 21 Dec 2026 | n/a | n/a |
| 21 Dec 2026 | claude-sonnet-5-5 (set on the server, CLAUDE_MODEL) | Replace retired model | Planted-error pack, 3 runs: 18/18 errors caught, 0 false alarms | Manas Verma |

## Changes

### 23 Dec 2026 - fixes after testing and public review
- **Verdict now comes from the findings.** PASS only when the report is complete and no finding is FAIL or WARN. If the AI summary reports problems not listed as findings, the verdict is WARN, never PASS.
- **Fail closed.** If the AI reply is cut off, unreadable or has no findings, the verdict is NOT CHECKED, with no score.
- **Daily self-test.** `/api/selftest` sends a small invoice with one planted GST error. A GitHub Action runs it every morning; a failure emails the owner.
- **Run log.** Each check writes one log line (time, model, document fingerprints, AI stop reason, token use). No document content is logged. Note: Render keeps logs for a limited period only.
- **Request limits.** The server accepts only the app's own request format, limits each visitor to 30 checks an hour, and refuses oversized files with a clear message instead of cutting them off (which corrupted large scans).
- **PDFs** are sent to the AI as documents (previously mislabelled as images).
- **Reply length** raised from 4,000 to 8,000 tokens; the AI is asked for shorter findings so reports finish.
- **Prompts** now include today's date and require every reported problem to appear as a finding.
- **Page notice:** demo only, dummy data only, AI provider named, results advisory. Model in use shown in the header. Law references marked as AI-generated.

### 21 Dec 2026
- Server sets the model and caps reply length; browser value ignored.

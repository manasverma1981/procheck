# PROC CHECK

A working prototype that reads procurement documents (quotation, purchase order, delivery challan, GST invoice) with an AI model and flags price, GST-rate, quantity and consistency problems before payment.

**Status: demo only, dummy data only.** Not approved for real or official documents. Results are advisory; a person reviews every finding and makes every decision.

Live demo: https://procheck-9ywm.onrender.com

## How it works
- `index.html`: the page. Uploads documents, builds the instructions for the AI, and works out the verdict from the AI's individual findings.
- `server.js`: Express server on Render. Holds the API key, chooses the AI model, checks requests, logs each run and runs the daily self-test.
- AI model: Claude (Anthropic, USA), set by the `CLAUDE_MODEL` environment variable. Hosting: Render (Oregon, USA).
- Built with AI-assisted coding (Claude). Requirements, rules, testing, deployment and governance: Manas Verma.

## Controls
| Control | How |
|---|---|
| Verdict follows the findings | PASS only if the report is complete and no finding is FAIL or WARN |
| Fail closed | Cut-off or unreadable AI reply gives NOT CHECKED |
| Daily self-test | GitHub Action calls `/api/selftest` at 08:00 IST; failure emails the owner |
| Change control | Model and rule changes recorded in `CHANGELOG.md`; test pack re-run before release |
| Run log | One line per check in Render logs (no document content) |
| Misuse limits | Only the app's own requests accepted; 30 checks per visitor per hour; oversized files refused |

## Manual fallback
If the self-test fails or a result shows NOT CHECKED, do not use the tool. Check the file by hand:
1. Compare each invoice rate with the last purchase price.
2. Look up each HSN code's GST rate in the official CBIC rate schedule.
3. Match quantities across PO, delivery challan and invoice.
4. Confirm the supplier GSTIN is the same on every document.
5. Re-add the line totals and the grand total.

## Known limits
- Tested only on a synthetic planted-error set (6 errors, 2 control lines, 3 runs: 18/18 caught, 0 false alarms). Not yet tested on valid-but-unusual documents, poor scans or handwritten bills.
- The score varies between runs on identical files; treat it as indicative only.
- Law references are AI-generated and must be verified.

## Governance
Assessed against ISO/IEC 42001, NIST AI RMF and India's DPDP Act (Dec 2026): risk register, impact assessment and statement of applicability held by the owner.

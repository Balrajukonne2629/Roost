# Roost | A free study platform for small teams

**Product and engineering proposal · 19 December 2026**

**Decision for the next release** — Keep Hive Intelligence deterministic. Make its answers trustworthy, then test whether friends actually help each other learn. Spend ₹0 on inference during the pilot.

This plan records the product discussion. It does not change the [v1 requirements](../PRD.md), [engineering rules](../AGENTS.md) or [database design](DATABASE_DESIGN.md). Model work remains parked. New sharing permissions, data collection and external processing require a separate product decision before implementation.

## 1. What a student should get for free

A student with a basic Android phone should be able to join friends, study, track progress, ask for help and return after missing a week. The same core experience should work on Windows. It should require no payment card, AI account, model download or paid teammate. The current team workflow requires connectivity. Local computation alone does not provide offline sync.

| Commitment | Practical consequence |
|---|---|
| Students pay ₹0 for the core experience | Keep timers, history, tasks, calendar, team coordination and rule-based Hive available without an AI key. |
| Target ₹0 recurring infrastructure spend during the pilot | Use existing hardware and free plans. Disable automatic upgrades and paid overages where available. If a service cannot enforce a hard ceiling, leave it disabled or restrict enrollment. |
| Protect trust | Propose no ads, sale of study data or paid rankings. Keep personal tasks and session notes private even from team admins. |
| Grow within capacity | Measure costs per active team, cap optional usage and pause new invitations before existing students lose access. A permanent ₹0 hosting bill at unlimited scale is unproven. |

The budget excludes developer time, students' mobile data, electricity, new hardware, domains, app store enrollment and signing. Check distribution costs before promising a public release. A free pilot can use a tested web build and privately distributed test builds where permitted.

## 2. The reason to choose Roost

Start with **3–8 friends preparing for the same exam**. Recruit one reachable cohort, such as classmates sitting the same DBMS paper. Keep the existing one-team-per-user rule. This segment is a pilot hypothesis.

| Existing option | What students already get | Implication for Roost |
|---|---|---|
| [YPT](https://play.google.com/store/apps/details?id=com.pallo.passiontimerscoped) | Live groups, study time, subject tracking and rankings | Timers and live presence are expected. |
| [Maarg](https://apps.apple.com/in/app/maarg-study-timer-tracker/id6814506572) | Syllabus planning, revision and friend accountability | A syllabus checklist alone gives little reason to switch. |
| [Study Together](https://www.studytogether.com/studyroom) and [Focusmate](https://www.focusmate.com/how-it-works/) | Shared study rooms or scheduled accountability | Test the value of an existing group that remembers what members need. |
| [Aspirant Pro](https://aspirantpro.samroid.com/exam-buddies.html) | Shared mock tests and question discussions | Reuse existing practice materials before building a question bank. |
| Group chat plus a spreadsheet | Familiar, cheap and flexible | This is the pilot's real comparison. Ask what Roost made easier than sending a message. |

**Hypothesis** — A group comes back when it can turn a specific question into help from a friend and verify whether that help worked. This is a testable distinction. The comparison does not establish market exclusivity.

### A complete example

1. After a DBMS session, Asha chooses **Ask my team**. Skipping this step saves the session just as quickly. Nothing is published automatically.
2. She previews “Can someone explain LEFT JOIN with an example?” The preview states that all current teammates can see it. Her private session notes stay private.
3. Ravi volunteers in a comment. They choose a time themselves. Hive never infers availability from private calendars.
4. Asha tries a different query and reports **I can do it now** or **Still stuck**. Only Asha can attest that the help worked. A closed task alone proves nothing about understanding.
5. If nobody replies, Asha can turn the question into a private revision task manually. No public failure label or repeated reminders.

**Test this before building it.** Use one existing shared task per question, comments for replies and a voluntary learner follow-up in the pilot interview. Explain that ordinary shared tasks follow existing creator/admin permissions. Avoid sensitive questions and do not promise anonymous posting. No new tables, matching model or background job is needed for this experiment.

## 3. What is ready and what needs work

Source review through commit `ee644bb`, including calendar migration 0019. Deployment and device behavior have not been verified here.

| Evidence | Next action and acceptance check |
|---|---|
| [Hive rules](../src/lib/hive-intelligence.ts) answer keyword questions. [The route](../src/routes/hive.tsx) supplies zero for open tasks and upcoming events. [Tests](../src/lib/__tests__/hive-intelligence.test.ts) inject example values. | First fix the route. Propose “my open personal tasks” and “events visible to me in the next seven local days” with explicit labels. Confirm definitions against the PRD. Test empty, nonempty, loading, denied and failed queries. Show unavailable when unknown. Verify all 14 required intents against a written checklist. |
| [Sessions](../src/hooks/use-sessions.ts) load 30 at a time. Hive derives totals from loaded sessions. | Compare a 31+ session week with an independent sum. Use bounded date-range aggregates independent of scrolling. Test equal timestamps, midnight, week rollover, saved timezone, edits and team changes. Preserve the member's own history after leaving. |
| [Handoff](CURRENT_STATE.md) records notification restrictions in 0018 and calendar ownership work in 0019. [Regression history](OLD_BUG_CHECK.md) includes older findings. | Verify the current migrations in an approved disposable local environment. Test allowed and denied operations across two teams, admins and former members. Do not assume working-tree SQL is deployed or that notification creation exists. |
| [Mail setup](MAIL_SETUP.md) describes custom SMTP. [Mail policy](MAIL_POLICY.md) limits optional mail to invitations. | Verify signup and password recovery with external test recipients before recruitment. [Supabase default SMTP](https://supabase.com/docs/guides/auth/auth-smtp) restricts recipients to project team members. Never grant students backend access. Use in-app invites or join codes if invitation mail is capped. These do not replace account recovery. |
| [Scale audit](SCALE_AUDIT.md) predates later pagination and index work. [Live status](../src/hooks/use-live-status.ts) advances the display locally. | Measure current queries and traffic again. Keep elapsed-time ticks local. Test reconnect, backgrounding, Android widget reconciliation and duplicate stop requests. |

**Release gate** — Before adding outside groups, demonstrate zero lost or duplicated sessions in the test scenarios, isolation across two teams, working signup and recovery, and usable controls on a 360 px Android screen with the keyboard open and on Windows. Record exact builds and results. Pause recruitment on any isolation or data-loss incident.

## 4. Two-week pilot and investment decisions

Recruit five outside groups with at least three members each, following [PRD §12](../PRD.md). Record how each currently handles questions, how long replies take and what happened to the last unanswered question. Ask permission for brief follow-ups. Record aggregate counts without copying messages, notes or identities into analytics.

| When | What to do | What changes the decision |
|---|---|---|
| Before day 1 | Run the release checks. Ask each group to bring one real topic and demonstrate the existing task flow once. | If signup, privacy or session saving fails, repair it before the pilot. |
| Days 1–7 | Observe requests, volunteers, learner confirmations, unanswered questions after 48 hours and friction. Count each request once. | If nobody asks, interview students privately about visibility, trust and effort. Avoid building automated matching yet. |
| Days 8–14 | Stop facilitator prompts. Ask which interactions would have happened in the old group chat anyway. | Look for voluntary reuse and concrete examples of a learner solving a follow-up problem. |
| Day 15 | Compare with each group's baseline, review failures and decide one next change. | A five-group pilot informs the next experiment. It cannot establish improved exam scores or long-term retention. |

**Proposed pass criteria**

- Retain the PRD bar of at least 3 of 5 teams with at least 3 members each logging 3 or more sessions in week two. Record every crash. Require zero isolation incidents and zero lost or duplicated sessions.
- For the new idea, aim for at least 3 of 5 groups with one learner-confirmed peer resolution in week two and at least 2 groups with a resolution in both weeks. Report raw counts alongside requests, including groups with none. Missing responses remain unknown.
- If retention passes but help fails, test private recovery planning next. If help works but retention fails, simplify joining and the return visit. If both fail, revisit the audience before adding AI. If both pass, build the smallest dedicated help flow and repeat with a second cohort.

## 5. Feature sequence and cheaper alternatives

| Idea | First useful version | Expand only when |
|---|---|---|
| Learn & Teach | A voluntary question and reply using tasks | Repeated use justifies a dedicated request with withdraw, volunteer, reopen and learner-confirm controls. |
| Recovery after missed days | Student picks remaining tasks, available minutes and deadline. Preview one revised day. Flag impossible workloads and ask what to defer. | Students accept and complete more rescheduled tasks than with manual planning. Never silently move deadlines. |
| Shared syllabus | Try 5–10 topics. Offer private confidence labels and separately opt-in “can help” or “need help” tags. Default to no sharing. | Topic discovery is a measured problem. Suppress public weakness grids and personal rankings. Confidence is self-reported. |
| Team missions | A shared task with a deadline and subtasks | Groups repeatedly coordinate milestones that the existing checklist cannot express. |
| Learning outcomes | Optional questions attempted, correct and a later independent retry | Students use the results without slowing session completion. Keep the denominator and distinguish skipped from zero. |
| Group memory | Manually save an author-approved explanation to the team vault | Students repeatedly search for old answers. Establish editing, deletion and attribution before indexing. |
| Proactive Hive | One dismissible suggestion explaining the evidence and offering a reversible action | Students act on it and report value. Remove noisy prompts. Avoid inferring mental health or ability from hours. |

Keep public leaderboards, video rooms, a general chatbot and custom LLM training out of the pilot. Each adds cost or moderation work without testing the main hypothesis.

## 6. Hive Intelligence roadmap

**Now** — Keep the current TypeScript rules and ordinary authenticated Supabase reads. Separate data retrieval, calculation and wording. Pass the saved timezone and current time into pure logic. Represent missing, failed and empty data separately. Compute facts once and reuse them across dashboard and Hive. Do not add provider SDKs, model settings, a Python service or a second database in v1.

**After pilot evidence and a scope revision** — Pick one optional mode for one measured need. Compare it against the same task completed with Core. The following are alternatives, not four releases to build in parallel.

| Mode | Best use | Limits and decision |
|---|---|---|
| Core, default | Exact totals, revision dates, workload checks, explicit peer offers | No inference cost. A template can explain why a suggestion appeared. Always retain this path. |
| Local, optional | Rephrasing an explanation on capable devices without sending it away | Benchmark Windows first. [Qwen3 1.7B](https://huggingface.co/Qwen/Qwen3-1.7B) under Apache 2.0 with [llama.cpp](https://github.com/ggml-org/llama.cpp) is a candidate. The [published Q8 file](https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/tree/main) is 1.83 GB before runtime memory. Enable Android only after testing representative phones. |
| Cloud, optional | A short explanation requested by a student when rules cannot help | Test one provider via an authenticated server endpoint with fixed input/output ceilings, per-member limits and a shared hard stop. Keep disabled unless its free allowance and data terms are verified. |
| Personal provider, optional | Advanced users who already operate a compatible local service or provider account | Prefer a user-controlled local endpoint or provider-approved delegated authorization. Never require another student's key. Skip a provider if there is no safe supported integration. |

### Protect the student and the budget

- Show exactly what will leave the device. For a first cloud trial allow only a deliberately entered topic or question, with a warning to omit personal details. Exclude notes, private tasks, chat history, files, teammate information and credentials. No automatic cloud fallback from local mode. Cancellation or failure returns to Core.
- Keep the service's credentials server-side. Authenticate requests, check current membership, restrict destinations and enforce quotas before dispatch. Reserve the worst-case token cost atomically, reconcile actual usage, handle duplicate requests and disable retries after quota errors. Never log raw prompts, keys or responses. Treat output as an untrusted draft. Require confirmation and normal app permissions for every write.
- Personal keys can incur real charges. [ChatGPT billing](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform) is separate from API billing. [Eligible promotional credits](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions) can expire. Never collect ChatGPT passwords, cookies or personal API keys in Roost's mobile or browser UI. Follow [provider key guidance](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety). Do not proxy arbitrary user URLs through Roost. A personal connection must be revocable and must never fund unattended team jobs.
- For local models, verify the artifact source, hash, redistribution terms and license notices. Show size before download and allow removal. Test slow networks, low storage, memory pressure, heat, battery and response times. Reject any build that interrupts a running timer. Keep model files out of the base app and the shared vault.
- Before any external trial, check provider retention, training use, geographic availability and requirements for students under 18. Start with consenting adults if these questions remain unresolved. Block external processing until requirements are satisfied.

### When a dedicated model earns its place

| Question | Baseline to beat | Candidate if baseline fails | Evidence to collect |
|---|---|---|---|
| When should I focus? | Compare completion rates by time slot, with sample counts | Small regression or boosted trees | Accepted suggestions and subsequent completion, compared with the student's usual slot |
| What should I revise? | Fixed review intervals adjusted after a retry | Recall model or knowledge tracing | Correct answers on delayed independent attempts |
| Who could help? | Match volunteered topics and explicit availability | Recommendation model | Confirmed resolutions, wait time and concentration of requests on a few helpers |
| Can I finish this plan? | Fit estimated minutes into available blocks | Constraint solver before ML | Feasible plans, edits required and tasks completed by deadline |
| Should I offer a restart? | Student-selected reminder after missed planned sessions | Simple classifier only if useful | Voluntary return and dismissals, including false alarms |

Use separate consent for training. Prefer personal on-device history. No pooling across teams by default. Define deletion and retraining procedures before accepting training data. Start with a small offline evaluation on consented or synthetic examples. Synthetic data tests software, not student outcomes. Compare against the baseline on later dates and previously unseen groups where relevant. Check sparse histories, unfamiliar topics and low-end devices. Ship only if the improvement repeats and justifies maintenance, privacy and battery costs. Otherwise keep the rule. Do not train a language model from scratch.

## 7. Can the pilot run for ₹0?

These are public plan snapshots checked on 19 December 2026. Recheck before enrollment and every expansion. Free hosted services have quotas and may change terms. Open model weights do not pay for compute or bandwidth.

| Resource | Published allowance or constraint | Roost decision |
|---|---|---|
| [Supabase Free](https://supabase.com/pricing) | 500 MB database, 1 GB files, 5 GB egress, 200 peak Realtime connections, 2 million Realtime messages and 500,000 function invocations per month. Inactive free projects can pause after one week. | Reuse the existing stack. Check actual remaining organization quotas and project health. Database and file usage accumulate across months. |
| [Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/) | 25 MiB maximum per static asset | Optional web distribution after checking routing, auth redirects and production build. Unsuitable for a single large model file. |
| [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) | 10,000 neurons per day on Free. Model availability varies. | Post-pilot candidate. Confirm account access before offering any model. Do not enable paid overflow. |
| [Groq](https://console.groq.com/docs/rate-limits) | Published free GPT-OSS 20B limits include 10 requests/minute, 100/day and 200,000 tokens/day. Separate token-per-minute limits apply. | Alternative for a small opt-in experiment. Verify the actual organization limits. Do not silently switch providers. |
| Self-hosting | A spare computer still needs power, connectivity, updates, backups and an operator | Useful for development and personal inference. Avoid relying on a student's laptop for shared production uptime. |

### Workload model

Assume five groups of five, 30 active days per month for conservative planning, two sessions per person per day, 20 database changes per person per day with five subscribed clients, and 1 MB of uncached downloads per person per day. These are illustrative inputs, not observed traffic. The two-week pilot should replace them with measurements.

| Monthly estimate | 25 daily users | 100 daily users | 500 daily users |
|---|---:|---:|---:|
| Session rows at 2 per day | 1,500 | 6,000 | 30,000 |
| [Realtime deliveries](https://supabase.com/docs/guides/platform/manage-your-usage/realtime-messages) at 20 × 5 per day | 75,000 | 300,000 | 1,500,000 |
| Uncached egress at 1 MB per day | 750 MB | 3,000 MB | 15,000 MB |
| Optional AI requests at 2 per day, daily total | 50 | 200 | 1,000 |

At these assumptions, 500 daily users exceed the example free egress budget threefold. Even 25 students downloading one 10 MB file every day would use 7.5 GB/month. Favor links and small text resources over repeated file downloads. Count all devices, reconnects, presence, chat, storage and API traffic separately when measuring. Daily users do not predict peak sockets. Measure database growth including indexes and events, then divide remaining space by observed daily growth to estimate runway.

**Optional cloud example.** At the listed [GPT-OSS 20B](https://huggingface.co/openai/gpt-oss-20b) Workers AI rates of 18,182 and 27,273 neurons per million input and output tokens, 500 input plus 300 total billed output tokens cost about 17.27 neurons. Theoretical ceiling is 578 such requests/day. With 20% reserved, it is 463/day. Reasoning tokens, other traffic and provider changes reduce capacity. Count all billed tokens, enforce a global limit and offer no guaranteed daily entitlement. For the pilot the AI allocation is zero.

### Operational limits and recovery

1. Before inviting anyone, record quota headroom, verify backups and test restoration on a disposable local target. Confirm mail delivery, free-plan enforcement and who will respond to incidents. Keep an enrollment switch separate from existing member login.
2. During the pilot check daily egress, total database and file sizes, peak connections, messages, function calls, mail failures, crashes and session reconciliation. Track aggregate counters without storing content. Record the period, active teams and app version.
3. At **70% actual or projected usage** of any quota, investigate the largest contributors. Bound queries, cache permitted summaries by user and team, invalidate on logout or team change, and limit uploads. Check time-to-exhaustion for cumulative storage.
4. At **85%**, pause enrollment and affected optional features. Preserve authentication, session writes and history access first. Show an explicit degraded state. Never claim an unsaved session succeeded. If the core cannot fit, stop growth and seek sponsorship or educational hosting before committing costs.
5. Expand one cohort at a time after a stable week with headroom. Exercise quota exhaustion, network failure, duplicate retries and simultaneous sessions on a disposable local setup. Confirm the fallback works with every model provider disabled.

## 8. First development queue

| Order | Deliverable | Evidence required |
|---|---|---|
| 1 | Close the existing isolation and timer checks on their own branches | Two-team allow/deny results, device logs, widget and restart tests |
| 2 | Correct Hive task and calendar counts, then validate session totals | Route-level fixtures covering failures, privacy, time boundaries and pagination, plus the intent checklist |
| 3 | Verify enrollment and measure a representative five-person workload | External signup/recovery result, projected quota sheet, tested backup and recovery path |
| 4 | Run the manual peer-help experiment | Week-one and week-two counts, learner feedback, incident log and a go/change/stop decision |
| 5 | Build one validated improvement | Compare with the manual workflow before considering any model integration |

For future database features, use team-scoped hooks, team-aware row-level security, owner checks and denied-read/write tests. Preserve membership and history rules. Show migration SQL for approval before applying it. Follow the project's local-only verification rules.

**Pilot record to copy per group**

| Anonymous group code | Week | Active members | Requests | Volunteers responding | Confirmed resolved | Unanswered after 48 h | Unknown outcome | Would use again and why |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| | | | | | | | | |

At the end, record the decision, the strongest counterexample, the cost per active group and the next assumption to test. The key question is whether a student got useful help and returned without being chased.

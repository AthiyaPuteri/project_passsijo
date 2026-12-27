# BIONS UX laws guide

**Version 1.0 · 27 December 2026 · React web and React Native · JavaScript**

Use these 20 principles when designing, implementing and testing BIONS paper trading. Help customers understand the order, correct a mistake and find out what actually happened.

**First design review** — Start with the [example order](#one-order-on-two-devices), read the [status messages](#when-the-result-is-uncertain), then run the [six review tasks](#six-review-tasks). The laws are design guidance. The examples below propose behaviour for the team to verify on a real build.

## Where to start

| Design question | Laws | First screen to inspect |
| --- | --- | --- |
| [Make the next action easy to find](#make-the-next-action-easy-to-find) | 1–4 | Pasar and instrument details |
| [Keep related information together](#keep-related-information-together) | 5–8 | Portofolio and order entry |
| [Design the order review](#design-the-order-review) | 9–12 | Order review and fees |
| [Make important moments clear](#make-important-moments-clear) | 13–16 | Onboarding, warnings and receipts |
| [Prevent mistakes and explain results](#prevent-mistakes-and-explain-results) | 17–20 | Data entry, submission and recovery |

### Keep these product decisions consistent

- **Simulation.** Display **Simulasi — menggunakan uang virtual** on every screen, including login, sheets, loading and errors. Use synthetic data. Keep the notice readable at small widths and large text sizes.
- **One backend.** React and React Native use the existing Express services and Oracle records. A worker can advance a simulated order after the API receives it. Firebase can supply isolated test fixtures. It cannot decide an order outcome or replace an unavailable API.
- **Customer control.** Research, community posts and educational content can link to an instrument. Start a trade only from an instrument or holding. Keep confirmation explicit. Avoid countdown pressure, preselected consent, trade streaks and celebratory animations for a buy.
- **Targets.** The web guide sets a 44 × 44 CSS px floor for actions and a 48 × 48 goal for touch. The native guide uses at least 48 × 48 logical units. Fitts’s Law describes size and distance. WCAG 2.2 distinguishes a 24 × 24 CSS px AA target criterion and a 44 × 44 AAA criterion, both with exceptions.
- **Memory and timing.** Group related facts by task. Never split a coherent group just to reach seven items. Acknowledge actions in under 400 ms as a design target. The actual server result can take longer.

## One order on two devices

Raka opens a fictional instrument called **DEMO** in Pasar on his phone. He wants 1,000 shares at a limit of Rp 5.000,00 per share. He later checks the order in the browser. The numbers follow the supplied training example. The symbol is illustrative.

| Review item | Example shown to Raka | Where the value comes from |
| --- | --- | --- |
| Account and simulation | Akun •501 · Simulasi 901 | Selected authorised account and paper run |
| Decision | Beli DEMO · 1.000 saham | Reviewed side, instrument and whole-share count |
| Terms | LIMIT · DAY · Rp 5.000,00 per saham | Maximum purchase price per share, valid for the current trading day |
| Gross value at the limit | Rp 5.000.000,00 | 1,000 × Rp 5,000.00 |
| Estimated fee | Rp 7.500,00 | Illustrative fee of 0.15% for this fixture only |
| Estimated hold | Rp 5.007.500,00 | Gross value plus estimated fee |
| Before submission | Daya beli saat ini Rp 10.000.000,00 | Latest server value |
| After the server confirms this hold | Daya beli tersisa Rp 4.992.500,00 | Display the refreshed server value |
| Available controls | Ubah order · Konfirmasi beli DEMO | Edit keeps the draft. Confirm sends the reviewed intent once. |

On web, place the review summary next to the ticket when space allows. On narrow screens, use a single reading order with the total immediately before the confirmation action. A sticky action must never cover the warning, input error or keyboard focus. If the user has hidden their balance, keep account totals masked. Display the order’s own terms before asking for confirmation.

Use the active simulator rules for fee, lot size and tick size. The documented MVP has no preview endpoint. Show an estimate only if supported by current inputs and rules. Label any unavailable value explicitly. If required price or rule data is stale, refresh and review again. A sell uses eligible settled shares and different reservation rules. Avoid copying the buy calculation into the sell view.

## Make the next action easy to find

A decision starts with a readable screen and controls people can reach.

### 01. Aesthetic-Usability Effect

A polished screen can feel easier. Check whether users can also read it correctly.

- **React web** — Align rupiah amounts by the decimal comma. Use the same scale, labels and signed gains or losses in both chart themes.
- **React Native** — Keep the symbol, last price and update time together. Show a gap for missing prices and offer a text summary of the chart.
- **Acceptance check** — Switch themes, then hide colour. Can the reader still tell a loss from a gain and a missing quote from zero?

### 02. Hick’s Law

Too many similar choices slow a decision. Show the options that fit this task.

- **React web** — On an instrument page, separate Beli and Jual from secondary actions such as adding the stock to a watchlist.
- **React Native** — Keep the ticket short. Show LIMIT and DAY as fixed facts. Explain them on request. Leave unsupported order types out.
- **Acceptance check** — Ask a new user to prepare a buy. They can identify the next step without opening a menu or sending the order.

### 03. Fitts’s Law

Large, easy-to-reach controls are easier to select. Give risky actions room.

- **React web** — Give each action at least 44 × 44 CSS px, including the hit area around a small eye or close icon. Aim for 48 × 48 on touch.
- **React Native** — Use at least 48 × 48 logical units. Keep the review button above the safe area and clear of the keyboard. Separate it from cancel.
- **Acceptance check** — Measure the actual hit areas. Use one thumb on a small phone and try each adjacent action. Neither triggers the other.

### 04. Jakob’s Law

Familiar navigation lets users carry what they already know into a new screen.

- **React web** — Keep Pasar, Order and Portofolio in a stable order. Returning from stock details restores the previous filters and list position.
- **React Native** — Keep Beranda, Pasar, Order and Portofolio in the tab bar. Push details above the tabs. Back returns to the source list.
- **Acceptance check** — Open a filtered list, scroll, inspect a row and go back. Confirm the same row and filters remain in view.

## Keep related information together

Help the customer connect each input, status and amount to the right action.

### 05. Miller’s Law

People handle related facts more easily in chunks. Group by meaning instead of counting to seven.

- **React web** — Group portfolio values by what the user needs to know. Separate available buying power, holdings and investment results.
- **React Native** — Put a short summary before expandable holdings. Spell out Daya beli and Saldo terselesaikan so users can compare them.
- **Acceptance check** — Ask how much can be used for a new buy while funds are reserved. The reader identifies buying power without arithmetic.

### 06. Doherty Threshold

Acknowledge an action in under 400 ms even when the network needs longer.

- **React web** — On confirmation, lock the action immediately and show “Mengirim order simulasi…” while the request is in progress.
- **React Native** — Give visible press feedback, keep the review still and announce the pending state once. Leave the amount unchanged.
- **Acceptance check** — Delay the API by three seconds. Time the first visible response from activation. There is no success message before a result.

### 07. Law of Proximity

Fields, units, examples and errors look related when they sit close together.

- **React web** — Place Harga limit per saham, its rupiah example and its error in one field group. Link the hint and error to the input.
- **React Native** — Keep the error directly under the price, above the next field. Scroll the whole group into view when the keyboard opens.
- **Acceptance check** — Enter an ambiguous price. The user can point to the affected field and explain how to fix it without searching the page.

### 08. Law of Similarity

Users expect controls with the same appearance to do the same job.

- **React web** — Use one filled style for the current primary action. Make status badges look like labels and filter chips look selectable.
- **React Native** — Reuse ActionButton and StatusBadge. Use the same words for pending, filled and cancelled on lists and details.
- **Acceptance check** — Compare the same order on both devices. A reader can distinguish a tappable filter from a read-only status without guessing.

## Design the order review

Give the user enough context to check a decision without going back.

### 09. Law of Common Region

A shared boundary tells the reader which facts belong to one object.

- **React web** — Give each order a labelled row or panel. Keep its remaining quantity, status and cancellation control inside that boundary.
- **React Native** — Use one OrderRow per order. Open the matching detail by ID. Keep unrelated market alerts outside the order card.
- **Acceptance check** — Show two orders for the same stock. Ask which one has 600 shares left. The user can open the correct one by reference.

### 10. Visual Hierarchy

Size, position and weight tell the user what to read first.

- **React web** — Lead a review with the side, symbol and quantity. Align the limit price and estimated total below. Keep account and run visible.
- **React Native** — Show the same facts in reading order. Give a stale-price warning priority over a chart or company logo. Block confirmation.
- **Acceptance check** — Ask for the side, stock, quantity, limit and estimated cost. Each is visible before confirmation, including at large text sizes.

### 11. Progressive Disclosure

Keep the decision visible and reveal supporting detail when requested.

- **React web** — Show fee estimate, total, funds available and any warning up front. Put fee calculations and rule details under Rincian biaya.
- **React Native** — Use an expandable section on the review sheet. Keep Edit and the main action accessible after the section opens.
- **Acceptance check** — Collapse every optional section. A user can still tell what will be submitted, what it may cost and what could block it.

### 12. Recognition over Recall

Show the context people need so they can recognise the right choice.

- **React web** — Show ticker and company name together in search. Carry the selected instrument, side and masked account into review.
- **React Native** — Repeat the instrument and quantity near confirmation. Let Ubah order return to the filled draft so the user can correct one field.
- **Acceptance check** — Ask a user to change only the quantity. The other fields survive, the estimate refreshes and a new review is required.

## Make important moments clear

Use emphasis and progress to build understanding. Avoid pressure to trade.

### 13. Von Restorff Effect

One distinctive element attracts attention. Choose the most important fact for this state.

- **React web** — Use one prominent action per review. When the quote becomes stale, make Perbarui harga the main action and block sending.
- **React Native** — Pair an alert icon with “Harga perlu diperbarui”. Give the warning its own space. Avoid flashing prices or urgent trade prompts.
- **Acceptance check** — Show an old quote beside a gain. The reader identifies the required refresh before trying to confirm a purchase.

### 14. Peak-End Rule

The most intense moment and the ending shape how the user remembers the task.

- **React web** — After submission, show a persistent result with a reference when known, the current status and a link to Order. Avoid toast-only receipts.
- **React Native** — If the reply is lost, keep Periksa status available after leaving the sheet. Offer a safe route back to the same request.
- **Acceptance check** — After a timeout, ask what happened and what to do next. The user can check the original request without starting another buy.

### 15. Goal-Gradient Effect

Visible progress can encourage completion. Use it for tasks the customer has chosen.

- **React web** — Show actual onboarding steps and mark only saved steps complete. Separate required consent from optional choices.
- **React Native** — Resume at the first unfinished step after login. Show Dalam peninjauan when approval is pending. Avoid trading streaks.
- **Acceptance check** — Close and reopen halfway through setup. Saved progress matches the server. Untouched optional consent stays unchecked. Only one account exists.

### 16. Serial Position Effect

People often remember the beginning and end of a sequence most clearly.

- **React web** — Start review with the action and instrument. End with the estimated total and a button naming the action, such as Konfirmasi beli.
- **React Native** — Repeat the side and symbol beside the final control on a long review. Keep intervening fee and risk information easy to find.
- **Acceptance check** — Read the screen in order with a screen reader. The first summary and final action agree, including after a change from buy to sell.

## Prevent mistakes and explain results

Let the system handle calculations while the customer stays in control.

### 17. Tesler’s Law

Move unavoidable work to the system while keeping meaningful choices with the user.

- **React web** — Use the active instrument rules to convert lots to shares. Show the conversion and use server buying power for a buy.
- **React Native** — For a sale, show the settled quantity available to sell beside the input. Explain why it may be lower than total holdings.
- **Acceptance check** — Change the lot-size fixture and refresh. Both clients show the new conversion. Neither accepts a quantity above the permitted amount.

### 18. Postel’s Law

Accept harmless variation in input. Ask for clarification when it could change an amount.

- **React web** — Trim outer spaces. With the proposed Indonesian input rule, 5000,00 previews as Rp 5.000,00 and becomes the exact string “5000.00”.
- **React Native** — Allow paste and show the same preview. For 5.000, ask the user to re-enter the price without a thousands separator. Keep their draft.
- **Acceptance check** — Try 5000, 5000,00, 5.000 and 5e3. Both clients agree. Only the first two pass the format check, subject to server rules.

### 19. Occam’s Razor

Remove steps that add no value. Keep safeguards that prevent expensive mistakes.

- **React web** — Use one order form and one review. Remove repeated confirmation popups and unsupported controls. Keep Ubah order available.
- **React Native** — Use a single review sheet. Offer an ordinary confirmation button alongside any slide gesture. Both call one guarded handler.
- **Acceptance check** — Complete a review with keyboard only and by tap only. The user can correct a mistake and submit exactly once without dragging.

### 20. Feedback Loops

Every action needs a clear response, an honest outcome and a sensible next step.

- **React web** — Show pending, uncertain, rejected and accepted outcomes in place. Distinguish order execution from settlement on the detail page.
- **React Native** — Show filled and remaining shares together. After cancellation, preserve earlier fills. Announce important changes without reading every tick.
- **Acceptance check** — Test a lost reply and a partial fill. The first offers a status check. The second shows the remaining quantity and only eligible actions.

## When the result is uncertain

A missing HTTP response means the phone cannot yet confirm the outcome. The backend state `UNKNOWN` describes a known order that needs reconciliation. Keep these cases separate. The Indonesian text below is proposed interface copy.

| Situation | Customer message | Next step |
| --- | --- | --- |
| Stale quote | Harga perlu diperbarui | Refresh the quote and rules. Ask for a new review if the terms change. |
| Request sent | Mengirim order simulasi… | Lock every submit path immediately. Keep the reviewed values on screen. |
| Reply missing | Hasil belum diketahui | Offer Periksa status for the original request. Do not offer a second purchase. |
| PENDING_ACK | Order diterima, menunggu konfirmasi pasar simulasi. | Show reserved funds when returned. Execution is still unconfirmed. |
| PARTIALLY_FILLED | Terpenuhi 400 dari 1.000 saham. Sisa 600 saham. | Show each fill. Offer cancellation only for the eligible remainder. |
| FILLED | Semua saham terpenuhi. | Show settlement per fill. Only show “Penyelesaian selesai” when all fills have settled. |
| CANCELED | Sisa order dibatalkan. | Preserve previous fills, costs and any outstanding settlement. |
| UNKNOWN | Status order sedang diperiksa. | Show known holds. Block cancellation until the backend resolves this state. |
| REJECTED | Order ditolak. | Give the safe reason and a way to correct the draft. Preserve valid inputs. |

For `QUEUED`, show the waiting session. For `WORKING`, show that the order is open and list the remaining quantity. For `EXPIRED`, keep the earlier fills. Never turn an unfamiliar state into success.

### Recover the original intent

1. On final confirmation, acquire a synchronous submission lock before awaiting the network. Both the button and optional slide use the same handler. Freeze the reviewed order and assign one idempotency key, a unique reference for this intent.
2. When a reply is lost, retain the original recovery reference for the correct owner and run. Show **Hasil belum diketahui** and **Periksa status**. Do not automatically submit again. A second device may refresh Orders independently.
3. Check `GET /api/v1/requests/{idempotencyKey}?operation=PLACE_ORDER` for the original operation. A missing receipt, including `404 REQUEST_NOT_FOUND`, leaves the result unresolved. Limit automated checks, then offer manual status, history and support.
4. Read the stored result. If it was accepted, fetch the current order by ID. The receipt may reflect an older state. Compare both clients at the same version. Keep a business rejection visible even when the receipt lookup itself succeeds.
5. If the state changes during cancellation, reload and show the new remaining quantity. Never automatically cancel a changed order. For an uncertain cancellation, check the cancellation key with `operation=CANCEL_ORDER`.
6. Verify the actual routes, operation names and responses against the chosen backend revision’s OpenAPI file before implementation.

## Atomic Design and handoff

| Level | Shared behaviour | Web implementation | Mobile implementation |
| --- | --- | --- | --- |
| Atom | ActionButton, StatusBadge, MoneyText | Native button, focus ring and semantic text | Pressable, accessible role, label and disabled state |
| Molecule | AmountField, OrderRow, BalanceCard | Input, unit, hint and associated error | TextInput with visible label, nearby guidance and reachable correction |
| Organism | OrderReview, PortfolioSummary | Labelled summary, cost breakdown and clear final action | Review sheet, safe bottom inset and accessible action |
| Template | Loading, empty, stale, error, pending and recovery states | Landmarks, keyboard order and polite status region | Screen-reader announcement and predictable Back behaviour |
| Screen | Pasar, Order, Portofolio, onboarding | Route and query state, restore list on return | Navigation focus, query state, app lifecycle and automatic masking |

Keep shared formatting, validation and outcome labels in plain JavaScript. Implement focus, device storage, navigation and accessibility separately on each platform. Keep order authorisation, buying power, holds, fills and settlement in the backend.

### Visual and motion rules

| Role | Light | Dark | Requirement |
| --- | --- | --- | --- |
| Surface and text | `#FFFFFF` / `#18222E` | `#15232E` / `#F0F6F7` | Normal text should reach 4.5 to 1 contrast on its actual surface. |
| Main action and text | `#71DBD3` / `#18222E` | `#71DBD3` / `#18222E` | Use dark labels in both modes. |
| Simulation and text | `#D6EC6A` / `#18222E` | `#D6EC6A` / `#18222E` | Keep the badge distinct from an action. |
| Gain and loss text | `#1E7B4A` / `#B42318` | `#88E3AE` / `#FFABA3` | Include a sign or text, even when using a chart. |

- Use the existing theme tokens. Preserve Verdana where licensed and available, and test the fallback. Verify the proposed dark theme on real devices.
- For pointer hover effects, add keyboard focus and a touch equivalent. Use the existing 90 ms press, 140 ms toggle, 180 ms reveal and 240 ms panel timings as starting points. Start feedback immediately. Never delay an error to finish a transition.
- In reduced motion mode, remove movement and decorative loops. Keep the wording, progress and completion state. Keep a direct button for any slide gesture. Where the existing slide is used, test a release at 79%, 80% and 81% of travel. Only the last confirms a valid review. Cancellation and backgrounding submit nothing.
- Announce important status changes once. On web, a persistent `role="status"` region can announce non-urgent updates. Avoid reading every price change. On mobile, verify announcements using TalkBack and VoiceOver.
- Hide private account values on backgrounding, including accessible labels, charts and tooltips. Keep them hidden after resume until the customer chooses to reveal them. A local privacy action must not change the saved account preference.

## Six review tasks

Use synthetic data. Give the participant only the task. Let them try without guidance and record what they think happened. Use the expected results below as design targets. Record what actually happens.

| Task | Prompt | Expected evidence | Laws |
| --- | --- | --- | --- |
| Find a stock | Find the fictional symbol DEMO, open its details, then return to the same filtered list. | Correct instrument, preserved filters and list position. Record wrong turns. | 2, 3, 4, 12 |
| Read the estimate | Before confirming, tell me what you are buying, how much could be held and whether a fee is included. | Correct side, quantity, limit, account and estimated total. No hidden fees or premature submission. | 5, 9, 10, 11, 16 |
| Correct a price | Paste 5.000. Enter five thousand rupiah, then change the quantity. What if the price is stale? | No guessed conversion. Other inputs survive. Stale prices block submission until refreshed and reviewed. | 7, 13, 17, 18, 19 |
| Lose the reply | Confirm once, then handle a simulated network interruption. Check the same request on the phone and the same order on web. | Visible response under 400 ms. One order for the reviewed intent. Matching facts at the same version. | 6, 14, 20 |
| Read a partial fill | Explain what happened to 400 filled shares and the remaining 600. What can still be cancelled? | Only the remaining shares can be cancelled when allowed. A fill and its settlement remain distinct. | 8, 9, 14, 20 |
| Resume setup | Leave onboarding before approval. Return with large text, then inspect the portfolio in both themes. | Saved progress is correct. Optional consent stays optional. Critical labels, masks and amounts remain legible. | 1, 5, 15 |

Test desktop and narrow web layouts, keyboard-only use, 200% browser zoom, Android and iOS, dark and light modes, enlarged text, reduced motion and slow or unavailable networks. Report any untested platform. For the 400 ms target, measure activation to the first visible state change separately from the request duration. Inspect slow cases as well as typical ones.

**Review record** — Capture the law IDs, build, screen, device, test conditions, observed result, redacted evidence, reviewer and next action. Keep a failed check open. Prioritise misleading order outcomes, unintended submissions, exposed balances and inaccessible confirmation paths before visual polish.

## Source notes

The project references are BIONS Frontend Developer Guide v1.5 §§5–6 and 11–15, BIONS Mobile Developer Guide v1.3 §§4–6, 9–10 and 17, BIONS Backend Developer Guide v2.0 §11.2, and the BIONS Web Motion Guide and Theme v1.2. The user supplied the 20 principles. The examples, Indonesian copy and checks are proposed applications. No deployment or user test is claimed.

### Further reading

- [Laws of UX](https://lawsofux.com/)
- [Fitts’s Law](https://lawsofux.com/fittss-law/)
- [Miller’s Law](https://lawsofux.com/millers-law/)
- [Doherty Threshold](https://lawsofux.com/doherty-threshold/)
- [Usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)
- [Progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/)
- [Target size AA](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- [Target size AAA](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html)
- [Status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)
- [Dragging](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)
- [Error prevention](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html)
- [Contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
- [Use of color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)
- [Visible focus](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)

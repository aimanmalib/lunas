# ADR-0004: Inside the Telegram Mini App, TON Connect only (R3)

Date: 2026-11-26 · Status: accepted

When `Telegram.WebApp.initData` is present, the pay page offers TON Connect only. The demo wallet button is not rendered at all
(not just hidden), `ton://` and `sendgrams` links are not used. This follows the Telegram bot platform terms on payments in Mini
Apps. A unit test and a browser test with a mocked Telegram object guard it.

/// <reference lib="dom" />
// Landing: the copy button next to the simulator command. Words come from data attributes filled from locales/.
for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-copy]")) {
  button.addEventListener("click", () => {
    const text = document.getElementById(button.dataset["copy"] ?? "")?.textContent ?? "";
    void navigator.clipboard.writeText(text).then(
      () => {
        button.textContent = button.dataset["done"] ?? button.textContent;
      },
      () => {
        const range = document.createRange();
        const target = document.getElementById(button.dataset["copy"] ?? "");
        if (!target) return;
        range.selectNodeContents(target);
        getSelection()?.removeAllRanges();
        getSelection()?.addRange(range);
      },
    );
  });
}

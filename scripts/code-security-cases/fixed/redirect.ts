export function afterLogin() {
  const next = new URLSearchParams(window.location.search).get("next");
  window.location.href = next === "reports" ? "/reports" : "/home";
}

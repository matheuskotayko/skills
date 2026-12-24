export function ProfileLink() {
  const site = new URLSearchParams(window.location.search).get("site") ?? "";
  return <a href={/^https:\/\//.test(site) ? site : "/"}>Site</a>;
}

// The 30 bars. Each one shows how often its secret has been hashed. A bar can go up, and never down.
export function bars(box) {
  const all = Array.from({ length: 30 }, (_, i) => { const b = document.createElement("div"), f = document.createElement("i"), t = document.createElement("s"); b.className = i > 27 ? "bar count" : "bar"; b.append(f, t); b.style.setProperty("--i", i); return b });
  box.replaceChildren(...all); let level = new Array(30).fill(0);
  const to = (d, name) => { level = d; box.dataset.now = name; all.forEach((b, i) => { b.firstChild.style.height = `${d[i] / 2.55}%`; b.classList.remove("low", "want"); b.title = `Byte ${i + 1}: hashed ${d[i]} times` }) };
  return {
    empty: () => to(new Array(30).fill(0), "empty"), sign: d => to(d, "signed"), top: () => to(new Array(30).fill(255), "top"),
    /** Marks where somebody else would need them. Returns how many are too high already. */
    want: d => { let n = 0; all.forEach((b, i) => { b.lastChild.style.bottom = `${d[i] / 2.55}%`; b.classList.add("want"); if (d[i] < level[i]) { b.classList.add("low"); n++ } }); box.dataset.now = "theft"; return n },
  };
}

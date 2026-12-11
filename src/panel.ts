// A side panel of rows of choices, driven by the arrow keys (Enter / Space picks) or the mouse.
// Used for the hangar (before a run), the shop (in a run's pause) and the radio. Its content is rebuilt
// on every render from a function, so it always shows the current state. Rows can carry a group: the
// groups become tabs and only the open tab's rows are shown.

export interface PanelItem { name: string; desc: string; tag?: string; selected?: boolean; off?: boolean; swatch?: string; pick: () => boolean }
export interface PanelRow { title: string; group?: string; focus?: string; items: PanelItem[] }
export interface PanelView { title: string; right: string; rows: PanelRow[]; note?: string; help: string }

export class Panel {
  private row = 0; private col = 0;
  /** Scroll the cursor into view on the next render (after keys; clicks leave the scroll alone). */
  private follow = false;

  constructor(private el: HTMLElement, private build: () => PanelView, private onFocus?: (focus: string | undefined) => void) {}

  reset() { this.row = 0; this.col = 0; this.el.scrollTop = 0; }

  private groups(rows: PanelRow[]): string[] {
    const g: string[] = [];
    rows.forEach((r) => { if (r.group && !g.includes(r.group)) g.push(r.group); });
    return g;
  }
  /** Indices of the rows on the open tab (all of them when there are no tabs). */
  private shown(rows: PanelRow[]): number[] {
    const grp = rows[this.row]?.group;
    return rows.map((_, i) => i).filter((i) => rows[i].group === grp);
  }

  move(dr: number, dc: number) {
    const rows = this.build().rows;
    if (!rows.length) return;
    const vis = this.shown(rows);
    if (dr) this.row = vis[(vis.indexOf(this.row) + dr + vis.length) % vis.length];
    const n = rows[this.row].items.length;
    this.col = dr ? Math.min(this.col, n - 1) : (this.col + dc + n) % n;
    this.onFocus?.(rows[this.row].focus);
    this.follow = true;
    this.render();
  }

  /** Opens tab k (absolute) or steps by d tabs. False if there are no tabs or nothing changed. */
  tab(k: number | null, d = 0): boolean {
    const rows = this.build().rows, g = this.groups(rows);
    if (g.length < 2) return false;
    const cur = g.indexOf(rows[this.row]?.group ?? "");
    const want = k ?? (cur + d + g.length) % g.length;
    if (want < 0 || want >= g.length || want === cur) return false;
    this.row = rows.findIndex((r) => r.group === g[want]);
    this.col = 0;
    this.onFocus?.(rows[this.row].focus);
    this.el.scrollTop = 0;
    this.render();
    return true;
  }

  /** Picks the item under the cursor (or the given one). False if it can't be picked (locked, too dear, ...). */
  pick(row = this.row, col = this.col): boolean {
    this.row = row; this.col = col;
    const it = this.build().rows[row]?.items[col];
    const ok = it ? it.pick() : false;
    this.render();
    return ok;
  }

  render() {
    const v = this.build();
    if (!v.rows.length) { this.el.innerHTML = ""; return; }
    this.row = Math.min(this.row, v.rows.length - 1);
    this.col = Math.min(this.col, v.rows[this.row].items.length - 1);
    const g = this.groups(v.rows), open = v.rows[this.row].group;
    const keep = this.el.scrollTop;
    let html = `<div class="hhead"><div class="gtitle">${v.title}<span id="gcount">${v.right}</span></div>`;
    if (g.length > 1) html += `<div class="ptabs">${g.map((n, k) => `<span class="tab${n === open ? " sel" : ""}" data-t="${k}"><span class="tnum">${k + 1}</span>${n}</span>`).join("")}</div>`;
    html += `<div class="hdesc"></div></div>`;
    for (const ri of this.shown(v.rows)) {
      const r = v.rows[ri];
      html += `<div class="hrow"><div class="htitle">${r.title}</div><div class="hgrid">`;
      r.items.forEach((it, ci) => {
        const cls = ["hcard", it.selected ? "sel" : "", it.off ? "off" : "", ri === this.row && ci === this.col ? "cur" : ""].join(" ");
        const sw = it.swatch ? `<span class="hsw" style="background:${it.swatch}; box-shadow:0 0 8px ${it.swatch}"></span>` : "";
        html += `<div class="${cls}" data-r="${ri}" data-c="${ci}"><span class="hn">${sw}${it.name}</span>${it.tag ? `<span class="ht">${it.tag}</span>` : ""}</div>`;
      });
      html += `</div></div>`;
    }
    if (v.note) html += `<div class="hnote">${v.note}</div>`;
    html += `<div class="ghelp">${v.help}</div>`;
    this.el.innerHTML = html;
    this.el.scrollTop = keep;
    // After keys, keep the cursor in view (below the sticky head), scrolling only the panel.
    const cur = this.el.querySelector<HTMLElement>(".hcard.cur");
    if (cur && this.follow) {
      const head = this.el.querySelector<HTMLElement>(".hhead")?.offsetHeight ?? 100;
      const top = cur.offsetTop, bot = top + cur.offsetHeight;
      if (top < this.el.scrollTop + head + 10) this.el.scrollTop = top - head - 30;
      else if (bot > this.el.scrollTop + this.el.clientHeight - 20) this.el.scrollTop = bot - this.el.clientHeight + 20;
    }
    this.follow = false;
    this.showDesc(v);
    this.el.querySelectorAll<HTMLElement>(".ptabs .tab").forEach((t) => { t.onclick = () => this.tab(Number(t.dataset.t)); });
    this.el.querySelectorAll<HTMLElement>(".hcard").forEach((c) => {
      c.onclick = () => this.pick(Number(c.dataset.r), Number(c.dataset.c));
      c.onmouseenter = () => {
        this.row = Number(c.dataset.r); this.col = Number(c.dataset.c);
        const vv = this.build();
        this.onFocus?.(vv.rows[this.row].focus);
        this.showDesc(vv);
        this.el.querySelectorAll<HTMLElement>(".hcard").forEach((x) => x.classList.toggle("cur", Number(x.dataset.r) === this.row && Number(x.dataset.c) === this.col));
      };
    });
  }

  private showDesc(v: PanelView) {
    const it = v.rows[this.row]?.items[this.col];
    const d = this.el.querySelector(".hdesc");
    if (d && it) d.innerHTML = `<b>${it.name}</b>: ${it.desc}`;
  }
}

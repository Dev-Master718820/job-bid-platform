type Page = {
  root: HTMLElement;
  main: HTMLElement;
  side: HTMLElement | null;
  footer: HTMLElement | null;
  content: HTMLElement;
};

function chunks(section: Element) {
  const heading = section.querySelector(":scope > h2");
  const content = [...section.children].filter((child) => child !== heading);
  const groups: Element[] = [];
  for (const entry of content) {
    const highlights = entry.matches(".rg-doc-item")
      ? entry.querySelector(":scope > ul")
      : null;
    if (!highlights || highlights.children.length < 2) {
      groups.push(entry);
      continue;
    }
    groups.push(
      ...[...highlights.children].map((line, index) => {
        const fragment = entry.cloneNode(true) as HTMLElement;
        if (index > 0) {
          fragment.classList.add("rg-doc-continuation");
          for (const child of [...fragment.children])
            if (!child.matches("ul")) child.remove();
        }
        fragment
          .querySelector(":scope > ul")
          ?.replaceChildren(line.cloneNode(true));
        return fragment;
      }),
    );
  }
  return { heading, groups };
}

export function paginateResume(source: HTMLElement): HTMLElement[] {
  const measurement = document.createElement("div");
  measurement.className = "rg-pagination-measure";
  document.body.appendChild(measurement);
  const header = source.querySelector(":scope > .rg-doc-header");
  const sourceFooter = source.querySelector(":scope > .rg-doc-footer");
  const sourceContent = source.querySelector(":scope > .rg-doc-content");
  const sourceMain = sourceContent?.querySelector(":scope > .rg-doc-main");
  const sourceSide = sourceContent?.querySelector(":scope > .rg-doc-side");
  const pages: Page[] = [];
  function addPage(): Page {
    const root = source.cloneNode(false) as HTMLElement;
    root.classList.add("rg-doc-page");
    if (header) root.append(header.cloneNode(true));
    const content = document.createElement("div");
    content.className = "rg-doc-content";
    const main = document.createElement("div");
    main.className = "rg-doc-main";
    content.append(main);
    const side = sourceSide ? document.createElement("aside") : null;
    if (side) {
      side.className = "rg-doc-side";
      content.append(side);
    }
    root.append(content);
    const footer = sourceFooter?.cloneNode(true) as HTMLElement | null;
    if (footer) root.append(footer);
    measurement.append(root);
    const page = { root, main, side, content, footer: footer ?? null };
    pages.push(page);
    return page;
  }
  function fits(page: Page, section: Element) {
    const bottomPadding = parseFloat(
      getComputedStyle(page.content).paddingBottom,
    );
    const edge =
      page.footer?.getBoundingClientRect().top ??
      page.root.getBoundingClientRect().bottom -
        parseFloat(getComputedStyle(page.root).paddingBottom) -
        parseFloat(getComputedStyle(page.root).borderBottomWidth);
    const deadline = edge - bottomPadding - 4;
    return section.getBoundingClientRect().bottom <= deadline;
  }
  function renderLane(
    lane: "main" | "side",
    content: Element | null | undefined,
  ) {
    if (!content) return;
    let pageNumber = 0;
    let page = pages[pageNumber] ?? addPage();
    const nextPage = () => {
      pageNumber++;
      page = pages[pageNumber] ?? addPage();
    };
    for (const section of content.children) {
      // Keep an entire section when it fits. Split only between entries or bullet lines.
      const all = section.cloneNode(true) as HTMLElement;
      page[lane]!.append(all);
      if (fits(page, all)) continue;
      all.remove();
      const { heading, groups } = chunks(section);
      let part: HTMLElement | null = null;
      let count = 0;
      for (const chunk of groups) {
        if (!part) {
          part = section.cloneNode(false) as HTMLElement;
          if (heading) part.append(heading.cloneNode(true));
          page[lane]!.append(part);
        }
        const child = chunk.cloneNode(true) as HTMLElement;
        part.append(child);
        if (
          !fits(page, part) &&
          (count > 0 || page[lane]!.children.length > 1)
        ) {
          child.remove();
          if (count === 0) part.remove();
          nextPage();
          part = section.cloneNode(false) as HTMLElement;
          if (heading) part.append(heading.cloneNode(true));
          page[lane]!.append(part);
          part.append(child);
          count = 0;
        }
        count++;
      }
    }
  }
  try {
    renderLane("main", sourceMain);
    renderLane("side", sourceSide);
    if (!pages.length) addPage();
    return pages.map((page) => page.root);
  } finally {
    measurement.remove();
  }
}

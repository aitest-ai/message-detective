(function (root) {
  const NS = "http://www.w3.org/2000/svg";

  function svgEl(name, attrs) {
    const node = document.createElementNS(NS, name);
    Object.keys(attrs || {}).forEach(function (key) {
      node.setAttribute(key, attrs[key]);
    });
    return node;
  }

  const SCENES = {
    bridge: { bg: "#d5e6ee", parts: [["rect", { x: 0, y: 108, width: 320, height: 52, fill: "#8fb4c4" }], ["rect", { x: 36, y: 86, width: 248, height: 16, fill: "#6d5344" }], ["polygon", { points: "36,86 160,52 284,86", fill: "#8a6a52" }], ["rect", { x: 70, y: 70, width: 10, height: 20, fill: "#5d4638" }], ["rect", { x: 240, y: 70, width: 10, height: 20, fill: "#5d4638" }]] },
    stall: { bg: "#f3e2c4", parts: [["polygon", { points: "40,78 160,36 280,78", fill: "#d36b4f" }], ["rect", { x: 58, y: 78, width: 204, height: 58, fill: "#f7f1e4" }], ["rect", { x: 78, y: 92, width: 36, height: 28, fill: "#e2b15a" }], ["rect", { x: 130, y: 92, width: 36, height: 28, fill: "#7ea36a" }], ["rect", { x: 182, y: 92, width: 36, height: 28, fill: "#d98a78" }]] },
    bread: { bg: "#f6ead2", parts: [["ellipse", { cx: 160, cy: 96, rx: 78, ry: 36, fill: "#e0a15a" }], ["ellipse", { cx: 118, cy: 90, rx: 28, ry: 16, fill: "#f2c48a" }], ["ellipse", { cx: 168, cy: 84, rx: 24, ry: 14, fill: "#c9843e" }], ["rect", { x: 70, y: 118, width: 180, height: 12, fill: "#8d5a32" }]] },
    school: { bg: "#d9e7d2", parts: [["rect", { x: 70, y: 58, width: 180, height: 78, fill: "#f4efe4" }], ["polygon", { points: "58,58 160,28 262,58", fill: "#c4564a" }], ["rect", { x: 142, y: 96, width: 36, height: 40, fill: "#6d5344" }], ["rect", { x: 92, y: 74, width: 28, height: 22, fill: "#9ec4d6" }], ["rect", { x: 200, y: 74, width: 28, height: 22, fill: "#9ec4d6" }]] },
    cloud: { bg: "#d5e4f2", parts: [["circle", { cx: 120, cy: 84, r: 28, fill: "#f7f4ee" }], ["circle", { cx: 156, cy: 74, r: 36, fill: "#f7f4ee" }], ["circle", { cx: 196, cy: 86, r: 26, fill: "#f7f4ee" }], ["rect", { x: 96, y: 88, width: 120, height: 28, fill: "#f7f4ee" }], ["rect", { x: 150, y: 40, width: 8, height: 22, fill: "#e0b15a" }]] },
    basket: { bg: "#f3e6cf", parts: [["path", { d: "M70 78h180l-18 58H88z", fill: "#c9843e" }], ["path", { d: "M108 78c0-28 104-28 104 0", fill: "none", stroke: "#6d5344", "stroke-width": "8" }], ["circle", { cx: 130, cy: 70, r: 14, fill: "#d98a78" }], ["circle", { cx: 160, cy: 62, r: 14, fill: "#e0b15a" }], ["circle", { cx: 190, cy: 70, r: 14, fill: "#7ea36a" }]] },
    books: { bg: "#e7eef2", parts: [["rect", { x: 48, y: 96, width: 224, height: 14, fill: "#6d5344" }], ["rect", { x: 70, y: 48, width: 28, height: 48, fill: "#245c73" }], ["rect", { x: 104, y: 40, width: 26, height: 56, fill: "#c4564a" }], ["rect", { x: 136, y: 52, width: 30, height: 44, fill: "#2f6f4e" }], ["rect", { x: 172, y: 44, width: 24, height: 52, fill: "#c9842a" }], ["rect", { x: 202, y: 56, width: 28, height: 40, fill: "#5c4a72" }]] },
    lantern: { bg: "#f8e7d2", parts: [["rect", { x: 154, y: 28, width: 12, height: 18, fill: "#6d5344" }], ["ellipse", { cx: 160, cy: 86, rx: 46, ry: 40, fill: "#d85a4a" }], ["rect", { x: 132, y: 48, width: 56, height: 10, fill: "#e7c56a" }], ["rect", { x: 132, y: 112, width: 56, height: 10, fill: "#e7c56a" }], ["path", { d: "M160 122v22", stroke: "#e7c56a", "stroke-width": "4" }]] },
    clinic: { bg: "#e5f0ea", parts: [["rect", { x: 78, y: 48, width: 164, height: 88, fill: "#f7f4ee" }], ["rect", { x: 146, y: 70, width: 28, height: 48, fill: "#d85a4a" }], ["rect", { x: 136, y: 84, width: 48, height: 16, fill: "#d85a4a" }], ["rect", { x: 96, y: 64, width: 30, height: 24, fill: "#9ec4d6" }], ["rect", { x: 194, y: 64, width: 30, height: 24, fill: "#9ec4d6" }]] },
    river: { bg: "#d7ebe3", parts: [["rect", { x: 0, y: 96, width: 320, height: 64, fill: "#6eab98" }], ["path", { d: "M0 112c40 16 80-16 120 0s80 16 120 0 80-16 80 0v48H0z", fill: "#8fd0b8" }], ["circle", { cx: 64, cy: 70, r: 18, fill: "#7ea36a" }], ["rect", { x: 58, y: 78, width: 12, height: 28, fill: "#6d5344" }]] },
    tree: { bg: "#e4f0d8", parts: [["rect", { x: 148, y: 92, width: 24, height: 48, fill: "#6d5344" }], ["circle", { cx: 160, cy: 72, r: 42, fill: "#3f7d4e" }], ["circle", { cx: 128, cy: 84, r: 24, fill: "#5e9a64" }], ["circle", { cx: 196, cy: 86, r: 22, fill: "#2f6a40" }]] },
    bus: { bg: "#e7eef6", parts: [["rect", { x: 36, y: 58, width: 230, height: 62, rx: "12", fill: "#f0c24d" }], ["rect", { x: 52, y: 70, width: 40, height: 24, fill: "#d5e6ee" }], ["rect", { x: 102, y: 70, width: 40, height: 24, fill: "#d5e6ee" }], ["rect", { x: 152, y: 70, width: 40, height: 24, fill: "#d5e6ee" }], ["circle", { cx: 86, cy: 124, r: 14, fill: "#243038" }], ["circle", { cx: 214, cy: 124, r: 14, fill: "#243038" }]] },
    goose: { bg: "#e7f2ea", parts: [["ellipse", { cx: 168, cy: 96, rx: 58, ry: 28, fill: "#f7f4ee" }], ["ellipse", { cx: 214, cy: 78, rx: 22, ry: 16, fill: "#f7f4ee" }], ["polygon", { points: "232,74 268,82 232,90", fill: "#e09a3e" }], ["circle", { cx: 220, cy: 74, r: 2, fill: "#243038" }], ["path", { d: "M150 96c-20 28-8 40 6 28", fill: "none", stroke: "#e09a3e", "stroke-width": "6" }]] },
    hall: { bg: "#e7eef2", parts: [["rect", { x: 64, y: 64, width: 192, height: 72, fill: "#f4efe4" }], ["polygon", { points: "48,64 160,28 272,64", fill: "#245c73" }], ["rect", { x: 142, y: 96, width: 36, height: 40, fill: "#6d5344" }], ["circle", { cx: 160, cy: 78, r: 14, fill: "#d85a4a" }], ["rect", { x: 154, y: 72, width: 12, height: 12, fill: "#f7f4ee" }]] },
    dogs: { bg: "#f6ead2", parts: [["ellipse", { cx: 118, cy: 100, rx: 36, ry: 24, fill: "#c9843e" }], ["circle", { cx: 146, cy: 78, r: 16, fill: "#c9843e" }], ["ellipse", { cx: 136, cy: 64, rx: 6, ry: 10, fill: "#8d5a32" }], ["ellipse", { cx: 200, cy: 104, rx: 32, ry: 22, fill: "#f2c48a" }], ["circle", { cx: 224, cy: 82, r: 14, fill: "#f2c48a" }], ["ellipse", { cx: 214, cy: 68, rx: 5, ry: 9, fill: "#e0a15a" }]] }
  };

  function mount(parent, key) {
    const scene = SCENES[key] || SCENES.stall;
    const svg = svgEl("svg", { viewBox: "0 0 320 160", role: "img", "aria-hidden": "true" });
    svg.appendChild(svgEl("rect", { x: "0", y: "0", width: "320", height: "160", fill: scene.bg }));
    scene.parts.forEach(function (part) {
      svg.appendChild(svgEl(part[0], part[1]));
    });
    parent.appendChild(svg);
  }

  function mountEditor(parent, face) {
    const svg = svgEl("svg", { viewBox: "0 0 64 64", role: "img", "aria-hidden": "true" });
    svg.appendChild(svgEl("circle", { cx: "32", cy: "32", r: "30", fill: "#f3e2c4" }));
    svg.appendChild(svgEl("circle", { cx: "32", cy: "36", r: "16", fill: "#f6d7b8" }));
    svg.appendChild(svgEl("path", { d: "M14 30c4-14 32-14 36 0", fill: "#4d4036" }));
    const brow = face === "worry" ? "M20 30l8-4M36 26l8 4" : (face === "focus" ? "M20 32h8M36 32h8" : "M20 32c2-2 6-2 8 0M36 32c2-2 6-2 8 0");
    svg.appendChild(svgEl("path", { d: brow, fill: "none", stroke: "#243038", "stroke-width": "2" }));
    svg.appendChild(svgEl("circle", { cx: "24", cy: "36", r: "2", fill: "#243038" }));
    svg.appendChild(svgEl("circle", { cx: "40", cy: "36", r: "2", fill: "#243038" }));
    const mouth = face === "worry" ? "M26 48c4-4 8-4 12 0" : (face === "focus" ? "M26 46h12" : "M26 46c4 4 8 4 12 0");
    svg.appendChild(svgEl("path", { d: mouth, fill: "none", stroke: "#8a3d2a", "stroke-width": "2" }));
    parent.appendChild(svg);
  }

  function mountTown(parent, band) {
    const fog = [0.72, 0.55, 0.36, 0.18, 0.06][Number(band)] ;
    const opacity = fog == null ? 0.36 : fog;
    const svg = svgEl("svg", { viewBox: "0 0 320 160", class: "town-map", role: "img", "aria-hidden": "true" });
    svg.appendChild(svgEl("rect", { x: "0", y: "0", width: "320", height: "160", fill: "#d5e6ee" }));
    svg.appendChild(svgEl("rect", { x: "0", y: "108", width: "320", height: "52", fill: "#8fb4c4" }));
    svg.appendChild(svgEl("rect", { x: "36", y: "78", width: "70", height: "40", fill: "#f4efe4" }));
    svg.appendChild(svgEl("polygon", { points: "28,78 71,48 114,78", fill: "#c4564a" }));
    svg.appendChild(svgEl("rect", { x: "150", y: "70", width: "54", height: "48", fill: "#f7f4ee" }));
    svg.appendChild(svgEl("polygon", { points: "142,70 177,46 212,70", fill: "#245c73" }));
    svg.appendChild(svgEl("circle", { cx: "250", cy: "86", r: "22", fill: "#3f7d4e" }));
    svg.appendChild(svgEl("rect", { x: "246", y: "96", width: "8", height: "22", fill: "#6d5344" }));
    const haze = svgEl("rect", { x: "0", y: "0", width: "320", height: "160", class: "town-fog", fill: "#8a3d2a" });
    haze.setAttribute("opacity", String(opacity));
    svg.appendChild(haze);
    parent.appendChild(svg);
  }

  root.MDAArt = { mount: mount, mountEditor: mountEditor, mountTown: mountTown, scenes: SCENES };
})(typeof globalThis !== "undefined" ? globalThis : this);

// Iconos propios de Cal Counter (trazo redondeado).
// Se escriben como <span class="msr">nombre</span> y hydrateIcons() los cambia por SVG.
const I = {
  add: '<path d="M12 5v14M5 12h14"/>',
  add_circle: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  arrow_back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  auto_awesome: '<path d="M11 3.5l1.9 4.6 4.6 1.9-4.6 1.9L11 16.5l-1.9-4.6L4.5 10l4.6-1.9z"/><path d="M18.5 14.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"/>',
  barcode_scanner: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M8 8.5v7M11 8.5v7M14 8.5v7M16.5 8.5v7"/>',
  bookmark: '<path d="M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1z"/>',
  bookmark_add: '<path d="M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1zM12 7.5v5M9.5 10h5"/>',
  chevron_left: '<path d="M15 5.5L8.5 12l6.5 6.5"/>',
  chevron_right: '<path d="M9 5.5l6.5 6.5L9 18.5"/>',
  chevron_down: '<path d="M6 9.5l6 6 6-6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  delete: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
  delete_forever: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/>',
  download: '<path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/>',
  upload: '<path d="M12 15V4m0 0-4 4m4-4 4 4M5 20h14"/>',
  edit_note: '<path d="M4 6h11M4 11h8M4 16h5M13.5 20l.8-3.3 5.4-5.4a1.6 1.6 0 0 1 2.3 2.3l-5.4 5.4z"/>',
  error: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5h.01"/>',
  flag: '<path d="M5 21V4h11.5l-2.2 4 2.2 4H5"/>',
  grid_view: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  repeat: '<path d="M17 3.5l3 3-3 3"/><path d="M4 11.5v-1a4 4 0 0 1 4-4h12"/><path d="M7 20.5l-3-3 3-3"/><path d="M20 12.5v1a4 4 0 0 1-4 4H4"/>',
  cardio: '<path d="M3 12.5h4l2.5-6.5 4.5 12 2.5-5.5H21"/>',
  steps: '<path d="M8 4.5c2 0 3 2 3 4.2 0 1.6-.6 2.3-.6 3.8H5.8c0-1.500-.8-2.400-.8-4.200C5 6 6 4.500 8 4.500zM6 15.500h4.300M16 7.500c2 0 3 1.500 3 3.800 0 1.800-.8 2.700-.8 4.200h-4.600c0-1.500-.6-2.200-.6-3.800 0-2.200 1-4.200 3-4.200zM13.700 18.500H18"/>',
  widgets: '<rect x="4" y="4" width="16" height="7" rx="2.5"/><rect x="4" y="14" width="7" height="6" rx="2"/><rect x="14" y="14" width="6" height="6" rx="2"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5M3.5 3.5v5h5M12 7.5V12l3 2"/>',
  local_fire_department: '<path d="M12 2.5c1 3.5-2 5.5-2 8.5 0 1.4.8 2.5 2 2.5s2-1 2-2.4c0-.9-.3-1.6-.6-2.3 2.6 1.3 4.6 4.1 4.6 6.7a6 6 0 0 1-12 0c0-4.6 4.6-7.2 6-13z"/>',
  menu_book: '<path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v15H7.5A2.5 2.5 0 0 0 5 20.5zM5 20.5A2.5 2.5 0 0 1 7.5 18H19v3H7.5M9 7.5h6M9 11h4"/>',
  monitoring: '<path d="M4 16.5l5-5 4 4 7-7M15 8.5h5v5"/>',
  no_food: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  photo_camera: '<path d="M4.5 8h2.8l1.9-2.8h5.6L16.7 8h2.8A1.5 1.5 0 0 1 21 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-9A1.5 1.5 0 0 1 4.5 8z"/><circle cx="12" cy="13.8" r="3.6"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8 8.5"/>',
  flip: '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"/>',
  restaurant: '<path d="M7 3v18M4.5 3v5a2.5 2.5 0 0 0 5 0V3M17 21V3c-2.2 1.2-3.5 3.8-3.5 7.5H17"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  search_off: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5M8.7 8.7l4.6 4.6M13.3 8.7l-4.6 4.6"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  water_drop: '<path d="M12 3.5c3.2 4.2 6 7.3 6 10.6a6 6 0 0 1-12 0c0-3.3 2.8-6.4 6-10.6z"/>',
  waving_hand: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c.9 1.2 2.1 1.8 3.5 1.8s2.6-.6 3.5-1.8M9 9.8h.01M15 9.8h.01"/>',
  // comidas
  bakery_dining: '<path d="M5 9h11v4.5A5.5 5.5 0 0 1 10.5 19h0A5.5 5.5 0 0 1 5 13.5zM16 10.5h1.2a2.6 2.6 0 0 1 0 5.2H16M8 3.5v2.5M11 3v3M14 3.5v2.5"/>',
  lunch_dining: '<path d="M3.5 11.5h17a8.5 8.5 0 0 1-17 0zM8 7.5c0-1.2 1.2-1.6 1.2-3M12 7.5c0-1.2 1.2-1.6 1.2-3M16 7.5c0-1.2 1.2-1.6 1.2-3"/>',
  nutrition: '<path d="M12 7.5c-1.6-1.3-5.2-1.4-6.5 1.6s-.4 6.6 1.4 9.1 3.6 2.6 5.1 1.7c1.5.9 3.3.8 5.1-1.7s2.7-6.1 1.4-9.1S13.6 6.2 12 7.5zM12 7.5c0-2.2 1-3.6 2.6-4.3"/>',
  dinner_dining: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z"/>',
};

// Alimentos a color, uno por comida del día.
const FOOD = {
  breakfast: '<path d="M10 13c0-5 6-7 14-7s14 2 14 7c0 3-1.500 4.500-3 5.500V38a4 4 0 0 1-4 4H17a4 4 0 0 1-4-4V18.500C11.500 17.500 10 16 10 13Z" fill="#C97B3A"/><path d="M13.500 13c0-3 4.500-4 10.500-4s10.500 1 10.500 4c0 2.300-1.500 3-3 4v20a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2V17c-1.500-1-3-1.700-3-4Z" fill="#F6CF8E"/><path d="M24 16c4 0 6 2.500 6.300 5.500.2 2 1.200 3 1 5.500-.3 4-3.300 7-7.300 7s-7.600-2.500-7.600-6.700c0-2.300 1.200-3.300 1.300-5.300.2-3.500 2.800-6 6.300-6Z" fill="#fff"/><circle cx="24" cy="25.500" r="4.600" fill="#FFB41F"/><circle cx="22.600" cy="24" r="1.200" fill="#FFE08A"/>',
  lunch: '<circle cx="16" cy="19" r="7" fill="#4CB05A"/><circle cx="24" cy="15" r="7.500" fill="#74CB6B"/><circle cx="32.500" cy="19" r="7" fill="#4CB05A"/><circle cx="18" cy="20" r="5" fill="#F04E45"/><circle cx="16.500" cy="18.500" r="1.300" fill="#FF9C94"/><path d="M25 22l5-11 6 3-4 9Z" fill="#FF9838"/><circle cx="25.500" cy="21" r="4" fill="#FFF3D6"/><circle cx="25.500" cy="21" r="2" fill="#FFC02E"/><path d="M5 22h38c0 9-5 16-12 18.500H17C10 38 5 31 5 22Z" fill="#3D7BE8"/><path d="M5 22h38c0 1.400-.1 2.700-.4 4H5.400C5.100 24.700 5 23.400 5 22Z" fill="#6FA2F7"/>',
  snack: '<path d="M24 14c5-4 15-3 16 5 1 9-9 22-16 24C17 41 7 28 8 19c1-8 11-9 16-5Z" fill="#F0413E"/><path d="M13 17c-1.500 1.500-1.800 4-1 6.500" stroke="#FF8F88" stroke-width="2.400" stroke-linecap="round" fill="none"/><g fill="#FFE08A"><ellipse cx="18" cy="23" rx="1.100" ry="1.600"/><ellipse cx="24" cy="21" rx="1.100" ry="1.600"/><ellipse cx="30" cy="23" rx="1.100" ry="1.600"/><ellipse cx="21" cy="29" rx="1.100" ry="1.600"/><ellipse cx="27" cy="29" rx="1.100" ry="1.600"/><ellipse cx="24" cy="35.500" rx="1.100" ry="1.600"/><ellipse cx="34.500" cy="20" rx="1.100" ry="1.600"/></g><path d="M24 11c-3-3-8-3-11 0 2 1 3 1.500 4 4 2-.5 3-1 4-2 .5 2 1.500 3.500 3 5 1.500-1.500 2.500-3 3-5 1 1 2 1.500 4 2 1-2.500 2-3 4-4-3-3-8-3-11 0Z" fill="#3DA653"/><path d="M24 12V6" stroke="#2C7F3E" stroke-width="2.600" stroke-linecap="round"/>',
  dinner: '<path d="M33 24l9-8.500c1-1 2.400-.2 2.100 1.200L42.500 24l1.600 7.300c.3 1.400-1.100 2.200-2.100 1.200Z" fill="#F0693F"/><path d="M17 14c3-5 9-6 13-4l-2 7Z" fill="#F0693F"/><path d="M4 24c5-8 12-11 18-11 7 0 12 6 15 11-3 5-8 11-15 11-6 0-13-3-18-11Z" fill="#FF8A5C"/><path d="M4 24c5 8 12 11 18 11 7 0 12-6 15-11-8 4-22 5-33 0Z" fill="#FFC3A3"/><path d="M17 15.500c3 5 3 12 0 17" stroke="#E45F36" stroke-width="2" stroke-linecap="round" fill="none"/><path d="M23 19.500c1.200 1.300 1.200 3 0 4.300M28.500 19.500c1.200 1.300 1.200 3 0 4.300" stroke="#E45F36" stroke-width="1.800" stroke-linecap="round" fill="none"/><circle cx="11.500" cy="22" r="1.900" fill="#23262B"/>',
};
export const foodIcon = (meal) => `<svg class="food-ic" viewBox="0 0 48 48" aria-hidden="true">${FOOD[meal]}</svg>`;

const FILLED = new Set(["water_drop", "local_fire_department"]);

export function svgIcon(name, filled = false) {
  const body = I[name] || I.info;
  const fill = filled && FILLED.has(name) ? "currentColor" : "none";
  return `<svg viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function hydrateIcons(root = document) {
  const list = root.querySelectorAll ? root.querySelectorAll(".msr:not([data-ic])") : [];
  const all = root.classList?.contains("msr") && !root.dataset.ic ? [root, ...list] : list;
  all.forEach((el) => {
    const name = el.textContent.trim();
    el.dataset.ic = name;
    el.innerHTML = svgIcon(name, el.classList.contains("fill"));
  });
}

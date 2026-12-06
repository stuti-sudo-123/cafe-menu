// Page and card colours, all from the Chente brand manual (cream, blue, green and the tints of each).
// `bg` is the background, `fg` the text and `gold` a small accent (the chef's choice tag).
// The admin picks one of these for each Popular pick; dishes with no colour chosen take them in this order.
// (The page itself moves through the light ones, mist > sky > aqua > mint > lime > paper, see Menu.jsx.)
export const THEMES = {
  forest: { label: "Forest green", bg: "#526847", fg: "#fffffd", gold: "#d0e2f3" },
  sky:    { label: "Brand blue",   bg: "#d0e2f3", fg: "#456242", gold: "#526847" },
  moss:   { label: "Moss",         bg: "#55784f", fg: "#fffffd", gold: "#d0e2f3" },
  mint:   { label: "Light green",  bg: "#d5e8c6", fg: "#3b5a37", gold: "#456242" },
  deep:   { label: "Deep green",   bg: "#456242", fg: "#d0e2f3", gold: "#b7d59e" },
  aqua:   { label: "Aqua",         bg: "#d6ebe6", fg: "#3d5e48", gold: "#526847" },
  lime:   { label: "Lime",         bg: "#e7f5d1", fg: "#456242", gold: "#a8323f" },
  mist:   { label: "Pale blue",    bg: "#e9f2f9", fg: "#456242", gold: "#a8323f" },
  paper:  { label: "Cream",        bg: "#fffffd", fg: "#456242", gold: "#b83b4d" },
  berry:  { label: "Strawberry",   bg: "#fdf1f2", fg: "#8c2e3f", gold: "#b83b4d" },
};
export const THEME_KEYS = Object.keys(THEMES);
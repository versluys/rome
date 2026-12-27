# The battle on a large screen

Three ways to lay it out, issue #63. The first is built. The other two are pictures, so that Eric can still pick one of them.

## The roll of units (built)

![In a fight](battle-desktop.jpg)

Your units stand in a column on the left. Select one and its panel opens at the foot, with its orders and their keys. The map has the right corner, and strength, clock and speeds are along the top. With nothing selected the foot of the screen is free.

Why this one: the way from a unit to its orders is short, twenty units fit without scrolling, and the middle and the right of the field stay free.

| The first card | A siege |
|---|---|
| ![First card](battle-start-desktop.jpg) | ![Siege](battle-siege-desktop.jpg) |

## The hearth

![One sill along the foot](battle-option-hearth.jpg)

Everything stands on one sill along the foot, close to what strategy games usually do, but it always hides the near ground and twenty units do not fit side by side.

## The wings

![Orders left, units right](battle-option-wings.jpg)

The orders are on the left and the units on the right over the map, so the foot is free, but the mouse crosses the whole screen for every order.

## How it works

- It turns on by the size of the window: from 1100 x 620. A smaller window and every phone keep the panels they had. `?input=touch` at that size gives the same layout without the keys.
- The code is in `src/render/hud/desk/`. It seats the buttons and cards that are on the page and makes no new orders.
- The pictures of the units are the battle's own figures, photographed by `src/render/hud/portraits/capture.ts`. Run it again when the figures change.
- In a grand battle the generals keep their own panels. Only the orders have changed there: they have signs and larger keys.

# Three looks for every screen (#327)

Eric picks one. Try them at `/play?look=a`, `/play?look=b` and `/play?look=c`. Without `?look` the page is as it was.

`side-by-side.jpg` shows A, B and C from left to right: the title, and the realm when the grain runs out. Each other picture is one look at one size. The pages in it, row by row: title, title signed out, new game with the heir; load, settings, menu; a city, the realm, the realm in hunger; players, the save conflict, the states of a button. The states page exists only for the picture.

## The looks

**A, Struck.** The game is a mint and every control is metal: what you can press stands proud, what you picked is struck into the plate, and what is off is a blank nobody has struck. Plates have a coin's beaded rim, the main button has its reeded edge, and the title is the coin itself.

**B, Ledger.** The game is the book of the realm, kept in gold ink on dark vellum, with ruled lines and no boxes. Figures stand in ruled columns, dots lead from a word to its number, and what you picked or must be warned of is noted in the margin.

**C, Firelight.** The screens are slabs of dusk-blue stone with a fire burning below them, and heat is the state: what you can press is warm at its foot, what you picked burns, and what is off is cold. The title is the ridge at night with its fires.

## Recommendation: C

- It is the one that belongs to this game only. The subtitle is Land of Fire and Gold, and here fire is how the screens work, not a decoration.
- What can be pressed, what is picked and what is off are the easiest to tell apart at a glance.
- Its blue stone keeps the gold for what matters. In A and B gold is on nearly everything.

What speaks against it: fire means "go" here, so a warning needs a second sign. It has one, the diagonal hatching. Its smallest contrast is also the lowest of the three.

B is the best for reading numbers and shows the most on a phone. A has the strongest single picture, the coin, but its rounded metal takes the most room: the page of a city is about 140 pixels longer than in B on a phone.

## Measured

Measured on the pictures themselves, the color of each text against what is really behind it, on every page above at 1440 x 900 and 844 x 390. The guide asks for 4.5 to 1.

| Look | Lowest | Where |
|---|---|---|
| A | 6.2 | the change beside coin and grain in the top bar |
| B | 5.0 | "Refuse" on the players page |
| C | 4.6 | "Danger" on the states page, held down. On a real page 4.7, the second line of a picked unit |

Every button and field is at least 44 pixels high and wide, and nothing is cut off at the side.

## What is not the guide's

- Colors are the guide's six and mixes of them, some mixed by eye. Words that warn are ember lifted with 35% of the text color, because plain ember is too dark on a warm ground.
- The coin, the ridge and the fires are drawn by the Interface agent and hold the place of Eric's own art. On the title three fires burn and the one on the right is cold. Which one is Gabriel's is for Eric to say.

## When he has picked

Delete the other two `.css` files in `src/screens/looks/` with their pictures (`coin.svg` is A's, `survey.svg` and `vellum.svg` are B's, `ridge.svg` and `stone.svg` are C's), fold what is left into `screens.css`, delete `looks/index.ts`, and write the choice into `docs/screens/design-guide.md`.

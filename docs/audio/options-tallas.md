# Tallas, three versions, third round (#403)

After the second round Eric took none of the three: "The trumpet and harmonica sound too tinny. Needs more warble. Guitar needs to not be so prominent." The steady, chill beat was not criticised, so it stays. He likes the western feel and wants it kept. No agent can hear: everything here is a measurement or a design choice.

```
python scripts/audio/build.py options-tallas --cache <dir>
python scripts/audio/build.py check
```

The score and the players are in `scripts/audio/options_tallas.py`. The files came out byte for byte the same when built a second time.

## The versions

All three run 58.3 seconds at 70 beats a minute, in E minor, four beats to a bar. A soft low drum, a plucked bass, a horse at a walk and a shaker carry the beat from the first bar to the last. There is no build. In the last two seconds everybody goes on in time and gets quieter.

| | What it is |
|---|---|
| A, warm trumpet | The trumpet leads, then harmonica, whistle and trumpet again. Gentle to middle warble. The guitar brushes one soft chord to a bar, with a lighter one in every other bar. |
| B, strong warble | The same notes and players as A. The trumpet's warble goes two and a half times as far, the harmonica's more than twice, the whistle's half as far again. The guitar trembles, and the echo is wide. |
| C, whistle and voices | The whistle leads with a wide warble over a wordless choir made in code. A low trumpet answers twice from far off. The harmonica has one note, near the end. The guitar has one chord in every second bar and no tune. |

## 1. Trumpet and harmonica: warm, not tinny

**Why they were tinny.** Round two used the loud recordings of the trumpet and a small, high harmonica. Loud brass and small reeds have a lot of edge. A phone cuts away the body under about 450 Hz and leaves the edge.

"Edge" is the energy from 2.5 to 8 kHz against the body from 300 Hz to 1.2 kHz, in dB. Lower is warmer. "Phone" is the same after a filter that cuts everything under 450 Hz. "Middle" is the middle of the spectrum on a phone.

| | Edge | Edge, phone | Middle, phone |
|---|---|---|---|
| Trumpet, round two, A and B | -2.3, -2.5 | -2.2, -2.4 | 1805, 1794 Hz |
| **Trumpet now, A, B, C** | -26.4, -25.3, -34.0 | -24.7, -23.5, -32.8 | 882, 875, 870 Hz |
| Warmest real solo trumpet measured, Freesound 417964 | -29.9 | -29.3 | 1038 Hz |
| Harmonica, round two, A, B, C | -5.9, -5.5, -7.9 | -4.0, -3.0, -7.8 | 1886, 1965, 1606 Hz |
| **Harmonica now, A, B, C** | -15.5, -14.6, -17.1 | -13.2, -12.4, -13.4 | 1086, 1111, 1033 Hz |
| Warmest real solo harmonica measured, Freesound 384228 | -13.4 | -11.7 | 898 Hz |

Six solo trumpets and six solo harmonicas under CC0 were measured. They served as a yardstick only: no sound of the trumpets or of 384228 is in the game.

**What was done.**

- **Trumpet.** Only the softest recordings of the same library are used, and the tunes lie five half steps lower.
- **Harmonica.** It is now a large chromatic one, in its lowest octaves.
- **Both** go through a gentle filter that follows the loudness (`cup`): softer is darker, and it opens and closes with the warble. For the harmonica this stands for two cupped hands.

A first try had the trumpet of A and B at -31 and -30 dB and the harmonica at -26 and -24. That was darker than any real harmonica measured and risked sounding muffled, so the filters were opened. The harmonica now stands by the warm real one, and the trumpet a little brighter than the warmest real one. In C the trumpet is far away and stays dark.

## 2. More warble

Every long note was followed in the finished sound of its player. "Swing" is how far the pitch goes either way, in cents (hundredths of a half step), between 3.5 and 7.5 swings a second, as the middle value of all long notes. "Steady" is the share of the pitch movement that lies in one even wave. A machine would have 100 percent.

| | Swing, first try | Swing now | Swing with echo, first try | With echo now | Steady, first try | Steady now |
|---|---|---|---|---|---|---|
| Trumpet, A | 24 | 24 | 20 | 20 | 87% | 87% |
| **Trumpet, B** | 44 | 60 | 36 | 52 | 89% | 80% |
| Harmonica, A | 9 | 9 | 10 | 10 | 67% | 67% |
| **Harmonica, B** | 13 | 21 | 12 | 18 | 70% | 71% |
| Whistle, A | 35 | 34 | 30 | 27 | 58% | 51% |
| **Whistle, B** | 42 | 51 | 28 | 34 | 60% | 51% |
| **Whistle, C** | 30 | 42 | 29 | 38 | 63% | 54% |
| The three whistlers themselves | 14 | | | | 35% | |

Round two and the real players were measured with an older meter. It reads low: two thirds of the true swing for trumpet and harmonica, and nearly nine tenths for the whistle. It is good for comparing, not for the true size.

| Older meter | Trumpet | Harmonica | Whistle |
|---|---|---|---|
| Pitch, cents: round two, A, B, C | 2, 1, none | 1, 1, 2 | 9, 11, 10 |
| **Pitch, cents: now** | 14, 36, 19 | 6, 13, 5 | 24, 34, 35 |
| Loudness on a phone, dB: round two | 0.4, 0.3, none | 0.8, 0.9, 1.2 | 3.1, 2.7, 3.7 |
| **Loudness on a phone, dB: now** | 1.8, 3.2, 3.9 | 3.3, 5.1, 4.7 | 2.6, 3.3, 2.5 |
| The same, with echo, now | 2.0, 2.2, 1.3 | 3.0, 3.4, 3.4 | 3.0, 1.7, 2.1 |
| Real players, pitch and loudness | 1 to 6, 0.3 to 1.5 | 10, 2.6 (403104) | 10, 2.1 (699254) |

- **It starts late and grows.** In the first quarter of a long note the trumpet moves 4 to 8 cents.
- **It runs about five to six swings a second** and is made swing by swing (`warble`). Each has its own length, depth and middle. In B the trumpet's swings differ in length by 20 percent, as with real players (11 to 20).
- **The trumpet swings in pitch, loudness and color** together, the loudness a moment after the lips. **The harmonica swings mostly in loudness and color,** as a hand does it.
- **The whistle** is widened only in the quick part of the whistlers' own movement. A try that widened all of it pulled the middle of a note up to 24 cents out of tune. Now the worst is 13.
- **Echo blurs a warble.** So the trumpet of B has less echo than the other tunes there, and the hills answer late.

## 3. The guitar in the background

The level of all guitars against all tunes, while a tune sounds, in dB:

| | Whole, before | Whole, now | Change | Phone, before | Phone, now | Change |
|---|---|---|---|---|---|---|
| A | -3.0 | -15.8 | 12.8 lower | -4.8 | -17.0 | 12.2 lower |
| B | -3.3 | -15.6 | 12.3 lower | -8.1 | -16.8 | 8.7 lower |
| C | -2.0 | -21.8 | 19.8 lower | -5.6 | -23.8 | 18.2 lower |

There is no picked figure, riff or guitar tune any more. The strings are brushed with very soft recordings, each stroke takes 22 to 40 thousandths of a second to speak, and a filter takes the twang.

## Sources

All CC0 1.0. No new source was added in this round. The license file of each library was read at the pinned commit, and the page of each Freesound recording was read on Dec 28, 2026. Freesound files are pinned by checksum in `freesound.sha256.json`.

| Source | Used for |
|---|---|
| [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e) | trumpet (softest layer), plucked double bass, violas of A and B |
| [VCSL](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e) | chromatic harmonica (Hohner Super 64), bells, shaker, wood blocks, bass drum |
| [Black And Green Guitars](https://github.com/sfzinstruments/karoryfer.black-and-green-guitars/tree/b3b3249d37dc977a1a297bd2dc053e6d9b6b805c), Karoryfer Lecolds, recorded by Brian Wood | the soft guitar chords |
| [THE WHISTLE](https://freesound.org/s/699254/), beautifuldaymonster1968 | nine single whistled notes. **Its tune is not used:** the page says it is modeled on a film composer |
| [Whistling_Tunes](https://freesound.org/s/369296/), georgisound, and [Cheery Whistling](https://freesound.org/s/411879/), Yin_Yang_Jake007 | sixteen single whistled notes, no tune |
| Our own scripts | the choir, the wind, the warble, the echo, the guitar's amplifier |

The two guitar recordings and the harmonica recording of round two are gone, so none of the three is "real players" now. A search for a warm CC0 solo with real vibrato found none that fits: the warm trumpet solos name a performer who is not the uploader, and the warmest harmonica has little vibrato (4 cents, 0.6 dB). The French horn of VSCO 2 CE was measured too. It is far darker (edge -40 to -62 dB) and would not carry on a phone.

## The leads

The leads are the Tallas tunes of `lands.md`, checked there. A and B play the two riding tunes at the walk and five half steps lower. The low trumpet of C plays the answer of `lands.md` an octave lower and then two long notes. Nothing imitates a film, a game or a record.

## The beat

Measured on the finished files by the script used for all lands. "Line" is how far the beats stand from one straight grid: spread and most. "Own" is the tempo found in each window of 12 seconds. "Felt" is the share of beats with a clear stroke within 40 ms, and "gap" the longest run without one. "Pulse" is how much stronger the strokes are on the half beats than between them. Density is strokes a second in the three thirds of the piece.

| | Tempo found | Line, ms | Own | Felt | Gap | Pulse | Density | Loudness of thirds, dB |
|---|---|---|---|---|---|---|---|---|
| A, round two | 74.00 | 2, 4 | 73.9 to 74.0 | 96% | 1 | 9.4 | 3.2, 3.5, 3.5 | -18, -17, -19 |
| B, round two | 70.00 | 1, 2 | 70.0 to 70.0 | 100% | 0 | 17.3 | 1.5, 1.7, 1.6 | -19, -18, -18 |
| C, round two | 70.00 | 4, 7 | 69.9 to 70.1 | 92% | 1 | 4.3 | 5.4, 5.1, 5.2 | -18, -19, -18 |
| **A now** | 70.00 | 2, 4 | 69.9 to 70.0 | 100% | 0 | 14.6 | 1.6, 1.8, 1.5 | -18, -18, -18 |
| **B now** | 70.00 | 3, 5 | 69.9 to 70.0 | 100% | 0 | 12.5 | 1.9, 2.1, 1.8 | -18, -18, -18 |
| **C now** | 70.00 | 1, 2 | 70.0 to 70.1 | 100% | 0 | 14.1 | 1.5, 1.6, 1.6 | -19, -17, -19 |

## The files

| | LUFS | Peak, dBTP | Phone, % | Low, middle, high, % | Loudest half second | Last 1.8 s | Silence | Largest jump |
|---|---|---|---|---|---|---|---|---|
| A | -18.0 | -2.0 | 51 | 31, 68, 2 | +4.7 | -4.5 | none | 6.0 |
| B | -18.0 | -2.0 | 52 | 30, 69, 2 | +6.4 | -4.3 | none | 6.5 |
| C | -18.0 | -2.0 | 62 | 28, 71, 1 | +6.9 | -6.9 | none | 5.8 |

"Phone" is the share of energy from 500 Hz to 4 kHz. In round two it was 58, 55 and 61. The jump is from one sample to the next against the usual one around it, where 14 is the alarm. The check for whining tones finds none. Spectrogram pictures were looked at: no holes, no hard cuts.

A lead stands 3 dB over all the rest, in at least one of five octaves, for this share of its time: trumpet 93, 92 and 73 percent (A, B, C), harmonica 87, 78 and 50, whistle 92, 87 and 94.

## Less robotic, by numbers

How steady the warble is stands in the table of part 2. From note to note, the loudness differs by:

| | Round two, A, B, C | Now, A, B, C | Real |
|---|---|---|---|
| Whistle, dB | 3.3, 2.3, 3.1 | 3.1, 3.1, 3.0 | 4.0 |
| Trumpet, dB | 2.7, 2.5, none | 2.9, 2.4, 2.5 | 1.5 to 4.4 |

## Weak points

- **B may be too much.** Its trumpet really swings 60 cents either way, more than half of a half step. That is far more than any trumpet measured.
- **The warble is still steadier than a person's:** the whistle 51 to 54 percent, against 35 for the whistlers themselves.
- **In B the echo eats the whistle's swing in loudness** (3.3 dB before it, 1.7 after). Its swing in pitch stays.
- **The warble of the trumpet is added, not played.** The soft recordings have almost none of their own. In A its swings are more even than a real player's.
- **The far trumpet of C** loses much of its warble in the echo.
- **A and B are the same notes.** If the tune is wrong, both are.
- **The whistle** is a sine wave that moves as a person's did.
- The Freesound files are the site's previews (MP3, about 128 kbit/s), as for all our Freesound sources.

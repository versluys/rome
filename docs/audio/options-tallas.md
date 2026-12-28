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
| B, strong warble | The same notes and players as A. The trumpet's warble goes nearly twice as far, the harmonica's about half as far again, the whistle's a little further. The guitar trembles, and the echo is wide. |
| C, whistle and voices | The whistle leads with a wide warble over a wordless choir made in code. A low trumpet answers twice from far off. The harmonica has one note, near the end. The guitar has one chord in every second bar and no tune. |

## 1. Trumpet and harmonica: warm, not tinny

**Why they were tinny.** Round two used the loud recordings of the trumpet and a small, high harmonica. Loud brass and small reeds have a lot of edge. A phone cuts away the body under about 450 Hz and leaves the edge.

"Edge" is the energy from 2.5 to 8 kHz against the body from 300 Hz to 1.2 kHz, in dB. Lower is warmer. "Phone" is the same after a filter that cuts everything under 450 Hz. "Middle" is the middle of the spectrum on a phone.

| | Edge | Edge, phone | Middle, phone |
|---|---|---|---|
| Trumpet, round two, A and B | -2.3, -2.5 | -2.2, -2.4 | 1805, 1794 Hz |
| **Trumpet now, A, B, C** | -31.2, -29.7, -34.0 | -29.4, -27.9, -32.8 | 814, 824, 869 Hz |
| Warmest real solo trumpet measured, Freesound 417964 | -29.9 | -29.3 | 1038 Hz |
| Harmonica, round two, A, B, C | -5.9, -5.5, -7.9 | -4.0, -3.0, -7.8 | 1886, 1965, 1606 Hz |
| **Harmonica now, A, B, C** | -25.9, -24.2, -17.1 | -23.1, -21.5, -13.4 | 687, 721, 1034 Hz |
| Warmest real solo harmonica measured, Freesound 384228 | -13.4 | -11.7 | 898 Hz |

Six solo trumpets and six solo harmonicas under CC0 were measured. They served as a yardstick only: no sound of the trumpets or of 384228 is in the game.

**What was done.**

- **Trumpet.** Only the softest recordings of the same library are used, and the tunes lie five half steps lower.
- **Harmonica.** It is now a large chromatic one, in its lowest octaves.
- **Both** go through a gentle filter that follows the loudness (`cup`): softer is darker, and it opens and closes with the warble. For the harmonica this stands for two closed hands.

The harmonica of A and B is now darker than any real one measured. That is on purpose, after the word "tinny", and it can be opened again with one number.

## 2. More warble

Held notes were followed in pitch, loudness and color. "Pitch" is how far one swing goes either way, in cents (hundredths of a half step). "Loudness" is the same in dB, on a phone. Both are the middle value of all held notes.

| | Pitch, player alone | Pitch, with echo | Loudness, player alone | Loudness, with echo |
|---|---|---|---|---|
| Trumpet, round two, A and B | 2, 1 | 1, 3 | 0.4, 0.3 | 1.1, 1.1 |
| **Trumpet now, A, B, C** | 14, 25, 19 | 10, 16, 8 | 1.9, 3.6, 3.9 | 2.0, 2.4, 1.3 |
| Harmonica, round two, A, B, C | 1, 1, 2 | 1, 1, 2 | 0.8, 0.9, 1.2 | 1.0, 1.3, 1.0 |
| **Harmonica now, A, B, C** | 6, 8, 5 | 5, 7, 2 | 3.8, 6.0, 4.7 | 3.5, 3.9, 3.4 |
| Whistle, round two, A, B, C | 9, 11, 10 | 10, 10, 13 | 3.1, 2.7, 3.7 | 2.7, 1.8, 2.9 |
| **Whistle now, A, B, C** | 30, 35, 25 | 18, 20, 20 | 2.7, 2.9, 2.6 | 2.9, 3.3, 2.5 |

Real players, measured the same way: trumpet solos 1 to 6 cents and 0.3 to 1.5 dB, a harmonica (403104) 10 cents and 2.6 dB, a whistler (699254) 10 cents and 2.1 dB. Ours now goes further than these, because Eric asked for more, except that our harmonica moves less in pitch. The whistle swings wider in pitch than in round two, but its loudness swings about as much as before.

- **It starts late and grows.** In the first quarter of a held note the trumpet moves 3 to 5 cents.
- **It runs 4.8 to 5.3 swings a second,** and is made swing by swing (`warble`). Each has its own length, depth and middle.
- **How uneven the swings are,** as spread of their length: trumpet 9, 10 and 15 percent, harmonica 17, 17 and 10, whistle 14, 14 and 18. Real players: 11 to 20.
- **The trumpet swings in pitch, loudness and color** together, the loudness a moment after the lips. **The harmonica swings mostly in loudness and color,** as a hand does it.
- **Echo blurs a warble.** A first try of B had so much echo that its trumpet swung less than A's on a phone. The echo of B is now longer but thinner.

## 3. The guitar in the background

The level of all guitars against all tunes, while a tune sounds, in dB:

| | Whole, before | Whole, now | Change | Phone, before | Phone, now | Change |
|---|---|---|---|---|---|---|
| A | -3.0 | -15.9 | 12.9 lower | -4.8 | -16.7 | 11.9 lower |
| B | -3.3 | -15.9 | 12.6 lower | -8.1 | -16.9 | 8.8 lower |
| C | -2.0 | -22.0 | 20.0 lower | -5.6 | -24.1 | 18.5 lower |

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
| **A now** | 70.00 | 2, 3 | 70.0 to 70.0 | 100% | 0 | 15.7 | 1.5, 1.5, 1.5 | -18, -18, -18 |
| **B now** | 70.00 | 2, 4 | 69.9 to 70.0 | 100% | 0 | 13.2 | 1.8, 1.9, 1.4 | -18, -18, -18 |
| **C now** | 70.00 | 1, 1 | 70.0 to 70.1 | 100% | 0 | 14.0 | 1.4, 1.5, 1.6 | -19, -17, -19 |

## The files

| | LUFS | Peak, dBTP | Phone, % | Low, middle, high, % | Loudest half second | Last 1.8 s | Silence | Largest jump |
|---|---|---|---|---|---|---|---|---|
| A | -18.0 | -2.0 | 47 | 32, 67, 1 | +4.6 | -4.2 | none | 5.6 |
| B | -18.0 | -2.0 | 50 | 30, 69, 1 | +5.2 | -4.4 | none | 6.2 |
| C | -18.0 | -2.5 | 62 | 27, 72, 1 | +5.9 | -7.0 | none | 5.9 |

"Phone" is the share of energy from 500 Hz to 4 kHz. In round two it was 58, 55 and 61. The jump is from one sample to the next against the usual one around it, where 14 is the alarm. The check for whining tones finds none. Spectrogram pictures were looked at: no holes, no hard cuts.

A lead stands 3 dB over all the rest, in at least one of five octaves, for this share of its time: trumpet 94, 91 and 73 percent (A, B, C), harmonica 87, 80 and 50, whistle 90, 87 and 92.

## Less robotic, by numbers

| | Round two, A, B, C | Now, A, B, C | Real |
|---|---|---|---|
| Whistle, share of the pitch movement that is one steady wave, % | 67, 64, 53 | 68, 71, 71 | 51 |
| Whistle, loudness from note to note, dB | 2.3 to 3.3 | 3.0, 3.2, 3.0 | 4.0 |
| Trumpet, share that is one steady wave, % | 93, 87, none | 84, 83, 87 | 72 to 95 |
| Trumpet, loudness from note to note, dB | 2.7, 2.5, none | 2.7, 2.6, 2.5 | 1.5 to 4.4 |

## Weak points

- **The whistle's warble is steadier than before** in B and C, most of all in C (71 percent against 53). That is the price of a wider warble added by the script.
- **Warm may be too dark.** Hardly any energy is left over 2 kHz (1 percent, before 5), and the phone share of A fell from 58 to 47 percent.
- **The warble is added, not played.** The soft trumpet recordings have almost none of their own. In A and B the trumpet's swings are a little more even than a real player's.
- **The far trumpet of C** loses much of its warble in the echo.
- **A and B are the same notes.** If the tune is wrong, both are.
- **The whistle** is a sine wave that moves as a person's did.
- The Freesound files are the site's previews (MP3, about 128 kbit/s), as for all our Freesound sources.

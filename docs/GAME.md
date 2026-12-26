# Game rules and modes

All of this is implemented once, in `packages/engine`, and is the same for every device at the table. The host's settings apply to everybody and are shown to everybody before the match.

## Cards

108 cards: per colour one 0, two each of 1 to 9, two Skip, two Reverse, two Draw Two; and four Wild and four Wild Draw Four. A second deck is added when more than 72 cards would be dealt. Colours also have a shape (red triangle, blue circle, green square, yellow diamond), so nothing depends on seeing colour.

## A turn

Play a card that matches the colour, number or symbol, or a wild card; otherwise draw one. A playable drawn card may be played at once. With two players Reverse acts as Skip. When time runs out the host draws a card for that player, or passes if they had drawn already. With "Must play" on, the host plays a card that fits instead. After two missed turns in a row a computer takes over until the player comes back.

**YEK!** Call it when you play your second-to-last card. Until the next player acts, anybody can catch you, which costs two cards.

**Wild Draw Four** may only be played when you hold no card of the current colour. The next player can accept, or challenge: if you did hold one, you draw four; if not, they draw six.

**End of a round.** The first empty hand wins and scores the cards left in the other hands: numbers at face value, action cards 20, wild cards 50. If the last card is a draw card, the next player still draws before scoring. A round in which nobody can move any more, or that goes round four times while almost no cards are left to draw, goes to the lightest hand.

## Settings

| Setting | Values (standard first) |
|---|---|
| Cards in hand | 7, or 3 to 10 |
| Stacking | off; same kind on same kind; any draw card on any draw card |
| Seven-Zero | off; a 7 swaps hands with a player you choose, a 0 passes all hands along |
| Jump-In | off; an identical card may be played out of turn |
| Draw until playable | off; on |
| Must play | off; you may not draw while you hold a playable card |
| Wild Draw Four challenge | on; off (then an illegal one cannot be played at all) |
| Penalty for a missed YEK! | 2, or 0 to 4 |
| Seconds per turn | 30, or 5 to 120, or no limit |

Presets: Classic, House party (stacking, Seven-Zero, Jump-In), Blitz (5 cards, 10 seconds), Marathon (draw until playable, stacking).

## Match formats

Every format works for single players and for teams; relay needs teams.

| Format | How it is won |
|---|---|
| Elimination (`classic`) | Most points after a number of rounds, or first to a number of points. |
| Championship | Each round gives table points by place, with one more for the winner. |
| Survival | The heaviest hand of each round loses a life. The last side with lives wins. |
| Relay | One member of each team plays each round, in turn, for a common score. |

Teams: 2v2, 3v3, 4v4 or any 2 to 5 sides of 1 to 5 players, up to 10 people. Team chat is separate from room chat.

## Challenges

Nine families with four difficulties each (36), plus one new challenge a day: Quick Victory, YEK! Master, Card Strategist, Comeback, Winning Streak, Speed Run, Survivor, Perfect Round and Colour Specialist. A challenge sets the opponents, the rules and the goal; progress that spans several matches is kept. Difficulties open at levels 1, 2, 5 and 8. To add one, add a row to `packages/engine/src/challenges.ts`.

## Tournaments

Single elimination, double elimination and round robin, for single players or teams, 2 to 32 entrants, public or private, started by hand or at a set time, online, on the local network or alone against the computer. Free places in the bracket are filled with byes. Tables open by themselves; somebody who does not come to the table within a minute loses that match by walkover.

While no person plays or watches in a tournament, the computers play about five times faster, so whoever is out does not wait long for the champion.

## Computer players

Easy plays any legal card and often forgets to call YEK!. Medium prefers useful cards. Hard and Expert also imagine many ways the hidden cards could be distributed, consistent with what they have seen, and play each move forward. None of them is given cards it could not see.

In 1v1 matches Medium beat Easy in about two of three. Hard and Expert were stronger than Medium by a smaller margin (about 53 % and 61 %), because luck decides much of the game; at a table of four the difference is hardly visible.

## Progress

XP for every finished match (half when only computers opposed you), 50 for each achievement, and the reward of a challenge. Levels unlock avatars, card backs, table themes and frames. None of it changes the game. Progress made offline stays on the device; online progress belongs to the account.

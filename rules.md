# R.E.S.E.T. Protocol: quick rules

R.E.S.E.T. is a four-player trick-taking game where both ends of a trick matter: the highest
unique card can win, while the lowest can receive an exposed Virus. Winning can also move your own
Virus toward exposure.

## Three ways to win

- Hold all four Virus cards, with all four Active, to win immediately.
- Be Virus-free after winning at least ten tricks over the game.
- Stay Virus-free for ten consecutive tricks without winning or receiving a Virus.

Wins are checked after each complete trick. Trick wins and quiet streaks carry across rounds.

## Deal and hand order

The standard play-card deck has 32 cards: 30 number cards (two 0s, one 1, then two copies of 2,
three of 3, and so on through seven 7s) plus two Jokers. With Destroy mode on, one 0 is replaced
by one Destroy card, keeping the deck at 32. The game also has four Virus cards.

Each player starts with seven play cards and one Dormant Virus; four play cards remain undealt.
In later rounds, deal each player enough play cards to make eight cards total, counting their
Viruses. Virus ownership and Active/Dormant status carry over.

Sort numbers low to high. Choose the special cards' left or right position before playing the first
card of a round; when Destroy mode is on, the Destroy card shares the Joker position. Viruses stay
to the right. Play one card clockwise. The trick winner leads next; if the trick is canceled, the
lead passes clockwise from its leader.

If number cards are trapped between Virus cards, play those cards first. Otherwise, play to the
right of your rightmost Virus; if there are no cards there, any card is legal.

## Tricks, repeats, and Jokers

The highest unique value wins; the lowest unique value sets the Virus-transfer target. A pair
cancels only that rank, leaving other unique values in play. If two different ranks repeat, all
four values match, or no valid value remains, the whole trick is canceled.

Three matching cards cancel that rank and expose the Dormant Viruses of the first two players who
matched. Exposure still happens if the whole trick is canceled. The triple does not win or set the
transfer target, but it does count toward Virus-movement distance.

A Joker copies a number card in the trick, chosen after all four cards are played. It cannot copy
another Joker. If both Jokers are played, they cancel each other; if no number card is played,
Jokers have no valid value.

With Destroy mode on, after all four cards are played, the Destroy card's owner removes one
opponent's number card or Joker from that trick. The Destroy card has no value. A destroyed play
does not count toward repeats, triple exposure, Joker choices, winner, Virus movement, or transfer.
Resolve any remaining Joker choices after the Destroy choice. Destroyed cards and the Destroy card
return to the deck at round end.

## The moving Virus

A Virus becomes Active when exposed at the far left. Active status normally lasts for the game, but
an ability can turn it Dormant again. After a non-canceled trick, the winner moves the leftmost
uninterrupted Virus group left by
the spread between valid values. If only one valid value remains, that value is the movement
distance. **All** moves the whole group; **One** moves only its leftmost Virus. A triple counts
toward the spread.

After movement, every Virus in the exposed far-left group is eligible, regardless of Active or
Dormant status. This includes Viruses exposed when cards are played, by a triple, or moved to the far
left during that trick. In **One** mode, the leftmost exposed Virus per owner transfers or resets;
in **All** mode, every exposed Virus per owner does. Each eligible Virus transfers to the player of the lowest valid
value, or resets to the far right if its owner is that player. A Virus spent on an ability remains
eligible if it is still exposed. A received Virus is Active at the far right and must move back to
the exposed end before it can transfer again. A canceled trick has no movement, transfer, or reset;
a triple can still expose Dormant Viruses.

## Optional Virus Abilities mode

Turn on Virus Abilities in game setup to use one randomly selected shared ability each round. Each
player with an Active Virus may use the ability once on their turn per trick. The leftmost Active
Virus in their hand becomes Dormant in place as the cost. The ability is an action, not an extra card.

- **Reverse hierarchy:** 0 is highest for that trick. The lowest-transfer target is reversed too;
  the numeric spread for Virus movement is unchanged.
- **Reset an opponent's Virus:** Choose a Virus in another player's hand and move it to the far
  right, keeping its Active or Dormant state.
- **Expose an opponent's Virus:** Choose any Virus in another player's hand and move it to the far
  left. Dormant Viruses become Active.
- **Destroy your own play:** Use this with your card play to destroy that card. It has no effect on
  the trick and cannot be copied, destroyed by the Destroy card, cause a repeat/cancellation, or
  count as a third copy.

When the mode is off, no Virus abilities are selected or used.

## Rounds

A round lasts as many tricks as the smallest play-card hand dealt to any player. Canceled tricks
count. At round end, shuffle all play cards back into the deck; Virus cards stay with their
owners. A quiet streak increases only if a player starts and ends a trick with no Viruses and
neither wins nor receives one.

import type { VirusMovementMode } from './game/types'

export function RulesSection({
  virusMovementMode,
  destroyCardMode = false,
  virusAbilitiesEnabled = false,
}: {
  virusMovementMode: VirusMovementMode
  destroyCardMode?: boolean
  virusAbilitiesEnabled?: boolean
}) {
  const movementMode = virusMovementMode === 'all'
    ? 'All moves the leftmost uninterrupted group together.'
    : 'One moves only the group’s leftmost Virus.'

  return (
    <details className="rules-section">
      <summary>
        <span>How to play</span>
        <span className="rules-mode-summary">
          Virus movement: {virusMovementMode === 'all' ? 'All eligible Viruses' : 'One Virus'}
          {destroyCardMode ? ' · Destroy card: On' : ''}
          {virusAbilitiesEnabled ? ' · Virus abilities: On' : ''}
        </span>
      </summary>
      <div className="rules-section-content">
        <section className="rules-signature">
          <h3>High wins. Low can catch the Virus.</h3>
          <p>
            The highest unique value wins the trick; the lowest can receive an exposed Virus.
            Winning can also push your own Virus toward exposure.
          </p>
        </section>

        <section>
          <h3>Three ways to win</h3>
          <ul>
            <li>Collect all four Viruses while all four are Active.</li>
            <li>Be Virus-free after winning at least ten tricks.</li>
            <li>Stay Virus-free for ten consecutive tricks without winning or receiving one.</li>
          </ul>
        </section>

        <section>
          <h3>Play a trick</h3>
          <p>
            Play one card clockwise. The winner leads next; if the trick is canceled, the lead passes
            clockwise from its leader. The lowest unique value sets the Virus-transfer target.
          </p>
          <ul>
            <li>
              A repeated rank cancels that rank; a single pair leaves other unique ranks in play.
              If two different ranks repeat, all four match, or no valid value remains, the whole
              trick is canceled.
            </li>
            <li>
              Three matching cards also expose the Dormant Viruses of the first two players who matched,
              even if the whole trick is canceled.
            </li>
            {destroyCardMode && (
              <li>
                The Destroy card has no value. After all four plays, its owner removes one
                opponent’s number card or Joker from the trick before Joker choices and resolution.
                A destroyed play has no effect; all cards return to the deck at round end.
              </li>
            )}
            <li>
              A Joker copies a number card, chosen after all cards are played. Two Jokers cancel each
              other; a Joker cannot copy another Joker and has no value if no number is played.
            </li>
          </ul>
        </section>

        <section>
          <h3>Move the Virus</h3>
          <p>
            After a non-canceled trick, the winner moves the leftmost uninterrupted Virus group left
            by the spread between valid values. If only one value remains, that value is the distance.
            {` ${movementMode}`} A triple counts toward the distance but cannot win. A Virus reaching
            the far left becomes Active.
          </p>
          <p>
            After movement, every Virus in the exposed far-left group is eligible regardless of
            Active or Dormant status, including Viruses exposed when cards are played, by a triple, or
            moved there this trick. In One mode, the leftmost exposed Virus per owner transfers or
            resets; in All mode, every exposed Virus per owner does. The lowest player receives each
            eligible Virus unless they own it, in which case it resets to the far right. A Virus
            spent on an ability remains eligible if still exposed. A received Virus is Active at the
            far right and must move back to the exposed end before it can transfer again. Canceled
            tricks stop movement, transfer, and reset.
          </p>
          <p>
            If number cards separate your Viruses, play those cards first. Otherwise, play to the right
            of your rightmost Virus; if no cards are there, any card is legal.
          </p>
        </section>

        <section>
          <h3>Deal and rounds</h3>
          <p>
            Four players start with seven play cards and one Dormant Virus each; four play cards
            stay undealt. Sort number cards low to high, choose the special cards’ left/right
            position before the first play of a round, and keep Viruses to the right. Later deals
            give each player eight cards total, counting Viruses. A round lasts as many tricks as
            the smallest play-card hand. Canceled tricks count; play cards are reshuffled at round
            end, while Viruses and trick wins carry over.
          </p>
          <p>
            Check wins after each complete trick. Trick wins and quiet streaks carry across rounds.
          </p>
        </section>

        {virusAbilitiesEnabled && (
          <section>
            <h3>Optional Virus abilities</h3>
            <p>
              One ability is randomly shared by everyone each round. On your turn, if you have an
              Active Virus, you may use it once per trick. The leftmost Active Virus becomes Dormant
              in place as the cost.
            </p>
            <ul>
              <li>Reverse hierarchy: 0 is highest; this also reverses the Virus-transfer target.</li>
              <li>Reset an opponent’s Virus to the far right without changing its Active/Dormant state.</li>
              <li>Expose any opponent’s Virus by moving it to the far left; Dormant Viruses become Active.</li>
              <li>Destroy your own card as you play it; it has no effect on the trick.</li>
            </ul>
          </section>
        )}
      </div>
    </details>
  )
}

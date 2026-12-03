# Critic: try to break every rule

Read `_common.md` first. You did not write these rules and you do not see the reasoning behind them: only
`$B/visual/rules.jsonl`, the manifest, the measure JSON and the pictures.

For each rule, strongest first:
1. Look for counter-examples among all current-era brand pieces (sheets per template and channel). List the ones the
   rule missed.
2. Pick a random 10% of its evidence and check them yourself, opening the files. Is the value right? Is the piece
   brand-made and in the era?
3. Check the support number: recount when it looks too round or too high.
4. Is it precise enough to build from? "Rounded corners" is not; "radius 8 px on a 48 px button (17%)" is.
5. Is the `why` honest? An `inferred` reason written as fact is a fail.
Write `$B/visual/critic.jsonl`: {rule_id, verdict: holds|weaker|wrong|vague, new_status, new_support, found_counter,
note}. Then apply it: `python3 $V/scripts/book.py $B --apply-critic` updates the rules. Report the rules you
lowered and why.

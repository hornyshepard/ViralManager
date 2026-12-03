# Critic: try to break every rule

Read `_common.md` first. Fresh eyes: you see `$B/copy/rules.jsonl` and the corpus, not the agents' notes.
For each rule, strongest first: search the corpus for counter-quotes (grep the words, read the surface), recount a
random sample of its evidence, check that the quotes are exact and from the brand (not customers), check that it is
precise enough to write from, and that an `inferred` why is labelled so.
Write `$B/copy/critic.jsonl`: {rule_id, verdict: holds|weaker|wrong|vague, new_status, new_support, found_counter, note}
and apply it: `python3 $V/scripts/book.py $B --apply-critic --skill copy`. Report what you lowered and why.

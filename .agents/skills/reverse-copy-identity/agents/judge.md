# Judge: which one did the brand write?

Fresh agent. You get only `$B/copy/proof/pairs.jsonl`: each pair has A and B, one written by the brand and one by a
writer imitating it, in random order. You have not seen the book or the corpus.
For each pair: pick the original (A or B), give a confidence (50-100) and the concrete reasons (a word, the rhythm,
punctuation, a formula, the joke, the length). Write `$B/copy/proof/judge.json` [{pair, pick, confidence, reasons}],
then run `python3 $C/scripts/copy_proof.py $B --score`.

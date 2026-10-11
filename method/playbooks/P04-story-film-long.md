# P04. A story, a series, a piece over a minute

**Use when** the output is longer than one or two clips.

**Steps**
1. **S0.** T01 with the real runtime. Decide the look mode once ([[look-mode]]).
2. **S2.** Story first ([[story-before-prompt]]): acts with titles, a five-slot character card, the reveal as a picture ([[format-narrative-and-drama]]). Write the dialogue.
3. **S2.** Sequence list: scenes, each one place and one side ([[one-side-per-generation]]). Each scene is one P03 job.
4. **S3.** One lock for the whole film; restate the identity lock at the start of every scene and at any 30 s point ([[length-ladder]]). Add one-way states for continuity ([[monotonic-state]]).
5. **S4 to S6.** Per scene, run P03 steps 3 to 5. Chain or extend where a scene continues ([[extend-and-chain]]).
6. **S8.** Assemble in story order, intercut sides ([[intercut-by-side]]), mirror for direction ([[screen-direction-flip]]), cut on beats ([[cut-on-motion-and-beat]]). Edit as you go.
7. **S7.** One music plan chosen by a person; ambience per place.
8. **S9.** QA per scene, then a whole-film pass (T11).

**Budget formula.** clips = runtime divided by clip length; takes = clips times 3; cost = takes times price per clip. Example: 3 minutes in 12 s clips = 15 clips, 45 takes, at 0.72 to 1.08 USD about 32 to 49 USD at 720p. Draft at 480p; finish only keepers. In one reference production 63 clips covered three scenes.

**Watch.** Identity drifts hardest in long single generations. Break the film into many short ones.

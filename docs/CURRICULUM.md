# Session 1 · Curriculum inventory

Home and the normal Levels menu use ACTIVE_LEVELS in levels/index.js. The ordered stageIds determine each count. The label at left is the current display position. Content keys stay fixed. The preceding row is the prerequisite for each row after 1.1. A pass moves to the following row through the existing review or next action. A miss stays on the same row. Completed levels remain replayable. The developer picker bypasses prerequisites.

| Stage | Content key | Interaction and existing completion rule | Feedback |
|---|---|---|---|
|1.1|range/identify|Select each of five models correctly once|Brief confirmation or retry|
|1.2|range/measure|Submit accepted readings for three reference shapes|Reading feedback and count|
|1.3|range/repeat|Submit three accepted estimates, retaining credit after misses|Estimate review and count|
|1.4|range/intermediate|Complete one estimate in the second band|Estimate review|
|1.5|range/advanced|Complete one estimate in the third band|Estimate review|
|1.6|range/independent|Complete one estimate with fewer cues|Level review, then 2.1|
|2.1|location/orient|Mark each of three locations within the existing 250 m tolerance|Location result and count|
|2.2|location/near|Submit one accepted map response in the first band|Location feedback|
|2.3|location/intermediate|Submit one accepted response in the second band|Location feedback|
|2.4|location/advanced|Submit one accepted response in the third band|Location feedback|
|2.5|location/independent|Submit one accepted response with fewer cues|Level review, then 3.1|
|3.1|adjustment/near|Complete the first preset exercise with first-try entries and an accepted finish|Stage review|
|3.2|adjustment/intermediate|Meet the same conditions for the second preset|Stage review|
|3.3|adjustment/advanced|Meet the same conditions for the third preset|Stage and level reviews, then 4.1|
|4.1|polar/guided|Use the paired fields and pass the existing latest-result check|Outcome review opens 4.2 on pass|
|4.2|polar/independent|Use full text and pass the outcome and procedure checks|Stage and level reviews, then 5.1|
|5.1|grid/guided|Use the single field and pass the same latest-result check as 4.1|Outcome review opens 5.2 on pass|
|5.2|grid/independent|Use full text and pass the outcome and procedure checks|Stage and level reviews, then Home|

The two guided checks require a completed latest set with at least one qualifying result out of twelve. Supporting comments do not veto a pass. Source of truth remains levels/level-4.js and js/completion.js. No assessment criteria changed.

## Save compatibility

The local key cff-trainer-levels-v1 stores zero-based indices under rangeStage, locationStage, adjustmentStage, polarStage and gridStage respectively. The first two activities use practiceDone. Stage 1.3 uses rangeCorrect. Stage 2.1 uses locationsDone and currentSite. Other unfinished attempts can restart. The passed record takes precedence over reset stage indices for completed rows. Developer runs are in memory. Only the toggle preference shares the player save.

Keep legacy slots 6 and 7 intact for linear and area archives. No new Level 6 is registered. Assign future content a distinct save slot and map its public number before enabling it. Stable IDs are metadata. Existing saves remain positional. Appending stages updates counts, but inserting or reordering requires an explicit index migration and tests.

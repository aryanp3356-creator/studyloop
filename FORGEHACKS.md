# StudyLoop · ForgeHacks December 2026

**AI + Education**
**Pitch** — StudyLoop catches confident mistakes in your explanations and brings them back sooner.

## Devpost description

Which chapter would you skip the night before an exam? Probably the one you feel sure about. That makes a confident misunderstanding especially easy to miss.

StudyLoop turns lecture notes into questions with page references. You explain a concept and rate your confidence. The model grades the explanation against the ideas the question actually asked about, without seeing your confidence. A partial answer can earn a hint and one more try.

The scheduler then compares confidence with the grade you accept. A low score normally returns in one day. If you were sure, it comes back in six hours. You can inspect the evidence, challenge the grade and see how that changes your review time before you save.

Live extraction checks each quoted passage against its cited page. The dashboard separates first-attempt blind spots from successful retries so an improved answer doesn’t hide the original mistake. This measures what changed during practice. Whether it improves retention over a semester is still an open question.

## Recording plan · 2 minutes 35 seconds

| Time | Show | Say |
| --- | --- | --- |
| 0–15s | Open an empty workspace. Switch confidence from 2 to 5. | “Which topic would you skip tonight? Watch the same example answer. One change moves the review from tomorrow to six hours from now.” |
| 15–40s | Show the live provider badge. Paste a short non-sensitive lecture with page markers. Open a source quote alongside the original. | “The model proposes concepts, quotes and rubrics. StudyLoop checks that the quote appears on that page. I still check that the interpretation makes sense.” |
| 40–75s | Show a question, confidence and a partial explanation. | “The question identifies which ideas it tests. The grader sees my explanation and those criteria. It doesn’t see how sure I am.” |
| 75–105s | Use one hint. Try again, reveal the evidence, then compare scores. | “I get one more attempt before seeing the full correction. I can see exactly which idea I missed.” |
| 105–135s | Show a real confident miss, adjust its grade, restore it and save. | “The model suggests a grade. I can challenge it. Code calculates the review time, and I see the change before saving.” |
| 135–155s | Show Upcoming, reload and point to the hint summary. | “I know what to revisit tonight. The dashboard keeps my first mistake visible even if the hint helped. The next test is whether I still remember tomorrow.” |

Use actual results for every claim. If a retry scores differently, describe the result shown. Keep the illustrative opening separate from the live model response. Use a fresh browser profile for the opening instead of clearing existing study history.

## Submission checks

- [ ] Verify the public build shows the interactive confidence example and a working live provider before recording.
- [ ] Show the problem, AI grading, review scheduling and saved result in a public video no longer than three minutes.
- [ ] Check the public repository, app and video while signed out. Include the demo link, video, code, track, team members and written explanation on Devpost.
- [ ] Describe any pre-existing work and what was built during the event. Disclose AI-assisted development accurately.
- [ ] Review [submission requirements](https://forgehacks-december-2026.devpost.com/) and [official rules](https://forgehacks-december-2026.devpost.com/rules).

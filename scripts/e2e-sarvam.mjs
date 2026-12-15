// Loaded only by the isolated browser-test server. Never forward provider requests.
const fetchNormally = globalThis.fetch;
globalThis.fetch = async function(input, init) {
  const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
  if (url.hostname !== "api.sarvam.ai") return fetchNormally(input, init);
  const body = JSON.parse(init?.body ?? await input.text());
  const role = body.response_format?.json_schema?.name;
  const {record, submissions} = JSON.parse(body.messages[1].content);
  const [first, second = first] = record.messages.filter(m=>!m.unreadable);
  if (!first) return new Response("Missing test input",{status:400});
  const line = (message, speech) => ({messageId:message.id, speech});
  let answer;
  switch (role) {
    case "defense": answer = {
      opening:line(first, "Jo asks whether the library works. Sam can still say no."),
      argument:line(second, "Sam's reply treats the location as a shared plan."),
    }; break;
    case "opposition": answer = {
      opening:line(first, "Why ask again unless the place was already under discussion?"),
      argument:line(second, "Sam says they agreed. Jo had reason to expect that answer."),
    }; break;
    case "defense_rebuttal": answer = {
      challenge:line(second, "Read the word ‘thought’. Sam gives us an expectation, Mr. Edgeworth. Where is Jo's promise?"),
      counter:line(first, "Jo asks a question. That leaves the answer open."),
    }; break;
    case "opposition_rebuttal": answer = {
      challenge:line(first, "A question can be a reminder, Mr. Wright. It does not erase an earlier agreement."),
      counter:line(second, "Sam names the same place. That helps explain the expectation, even if the agreement is uncertain."),
    }; break;
    case "defense_final_reply": answer = {
      challenge:line(second, "Look at the order. Sam names the library after Jo suggests it."),
      counter:line(first, "Jo supplied the location. Repeating it cannot establish a prior agreement."),
    }; break;
    case "opposition_final_reply": answer = {
      challenge:line(first, "Even a reminder can name the meeting place. Jo's wording leaves that possibility open."),
      counter:line(second, "Sam could reasonably expect a meeting without claiming that Jo broke a promise."),
    }; break;
    case "judge":
      if (!submissions.defenseFinalReply || !submissions.oppositionFinalReply) return new Response("Missing rebuttals", {status:400});
      answer = { caseTitle:"The Library Meeting", verdict:"NAH", explanation:"Sam expected the library, but Jo's question proves neither a broken promise nor an unreasonable demand.", citations:[first.id,second.id] };
      break;
    default: return new Response("Unexpected test request", {status:400});
  }
  const reactions = {
    defense: ["tap_paper", "nod"], opposition: ["shake", "impatient"],
    defense_rebuttal: ["point", "think"], opposition_rebuttal: ["skeptical", "shrug"],
    defense_final_reply: ["slam", "confident"], opposition_final_reply: ["bracing", "bow"],
  };
  if (role === "judge") answer.reaction = "consider";
  else Object.values(answer).forEach((line, index) => { line.reaction = reactions[role][index]; });
  return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(answer)}}]});
};

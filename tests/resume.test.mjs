import { fragmentFor, linkWithText, textFromLink, stopFields, cleanSnippet, linkAtTime, opensAtTime, stopOf } from "../src/resume.js";
const eq=(a,b,m)=>{ if(a!==b){console.log("FAIL",m,"\n  got ",a,"\n  want",b); process.exitCode=1} else console.log("ok  ",m) };
eq(fragmentFor("Dios es amor."), "text=Dios%20es%20amor.", "short exact");
eq(fragmentFor("  “La persona   humana,\n es el camino”  "), "text=La%20persona%20humana%2C%20es%20el%20camino", "cleans quotes/spaces, encodes comma");
eq(fragmentFor("one two three four five six seven eight nine ten"), "text=one%20two%20three%20four,seven%20eight%20nine%20ten", "long -> range");
eq(fragmentFor("well-known self-evident"), "text=well%2Dknown%20self%2Devident", "hyphens encoded");
eq(linkWithText("https://a.com/x", "hola"), "https://a.com/x#:~:text=hola", "no hash");
eq(linkWithText("https://a.com/x#sec", "hola"), "https://a.com/x#sec:~:text=hola", "keeps #section");
eq(linkWithText("https://a.com/x#:~:text=old", "hola"), "https://a.com/x#:~:text=hola", "replaces old fragment");
eq(textFromLink("https://a.com/x#:~:text=the%20quick,lazy%20dog"), "the quick … lazy dog", "reads range");
eq(textFromLink("https://a.com/x#:~:text=pre-,the%20fox,-suf"), "the fox", "drops prefix/suffix");
eq(textFromLink("https://a.com/x"), "", "no fragment");
eq(JSON.stringify(stopFields("https://a.com/x#:~:text=hi")), '{"stopText":"","stopLink":"https://a.com/x#:~:text=hi"}', "pasted link");
eq(JSON.stringify(stopFields(" «el camino» ")), '{"stopText":"el camino","stopLink":""}', "pasted text");

// Videos and podcasts
eq(linkAtTime("https://www.youtube.com/watch?v=abc&t=10s", 1500), "https://www.youtube.com/watch?v=abc&t=1500s", "YouTube replaces old t");
eq(linkAtTime("https://youtu.be/abc?si=x", 90), "https://youtu.be/abc?si=x&t=90s", "youtu.be short link");
eq(linkAtTime("https://www.youtube.com/embed/abc", 90), "https://www.youtube.com/embed/abc?start=90", "YouTube embed uses start");
eq(linkAtTime("https://vimeo.com/123#t=5s", 90), "https://vimeo.com/123#t=90s", "Vimeo hash");
eq(linkAtTime("https://example.com/ep1.mp3?x=1", 90), "https://example.com/ep1.mp3?x=1#t=90", "audio file media fragment");
eq(linkAtTime("https://open.spotify.com/episode/x", 90), "https://open.spotify.com/episode/x", "other sites unchanged");
eq(linkAtTime("javascript:alert(1)", 90), null, "unsafe link refused");
eq(JSON.stringify([opensAtTime("https://m.youtube.com/watch?v=a"), opensAtTime("https://open.spotify.com/episode/x")]), JSON.stringify([true, false]), "knows which links can start at a time");
eq(JSON.stringify(stopOf({ to: 1530 }, { unit: "time", link: "https://youtu.be/a" })), JSON.stringify({ text: "25:30", link: "https://youtu.be/a?t=1530s", time: true, exact: true }), "video stop is the ending time");
eq(JSON.stringify(stopOf({ to: 60, stopText: "ignored" }, { unit: "time", link: "" })), JSON.stringify({ text: "1:00", link: null, time: true, exact: false }), "video without link");

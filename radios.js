/* Zulu Shack radio models.
   Each entry tells the app how to talk to one radio over its serial (CAT) cable.
   To add a radio, copy an entry, change the id and name, and fix the commands from the
   maker's CAT manual. Nothing else in the app needs to change.

   Fields
     id, name, maker   Shown in the list. id must be unique and never change once released.
     proto             Command family. Only "yaesu" (text commands ending in ;) is built so far.
     checked           "field"  = confirmed on a real radio
                       "manual" = copied from the maker's manual, not yet confirmed
                       "guess"  = taken from a similar radio, treat with care
     tested / untested Short plain-language lists shown to the user.
     serial            bauds = speeds the radio offers, baud = default, stop = stop bits
     cmd               Text sent to the radio. {f8} / {f9} = frequency in Hz with 8 / 9 digits,
                       {m} = mode code. meters = commands that read ALC, power and SWR.
     reply             Patterns for the radio's answers (regular expressions, as text).
                       meterKeys says which meter each digit means.
     modes             Mode code -> name, for display.
     modeCw            Mode code for ordinary CW (the mode the app returns to).
     dataModes         [code, label] pairs the user can send in. dataDefault is the first choice.
     notes             Radio settings the user must make by hand.
     audio             Facts about the radio's audio input, for the Audio box.
     caps              What the radio can do. The app switches off (greys out) any control the
                       radio can't use, and says why. cat = talks over a serial cable,
                       tune = frequency can be set, mode = mode can be set, smeter / meters =
                       receive and transmit meters can be read, send = the app can key it.
     capNotes          Plain-language reasons shown when something is switched off.
     range             Lowest and highest frequency the radio accepts, in Hz.
     lsbModes          Mode codes that are lower sideband based (tuning direction is reversed).
     modeButtons       [label, code] pairs for the mode buttons.
     fixed             For crystal-controlled radios: freq = the crystal frequency in Hz.
*/
window.RADIOS = [
  {
    id: "ft450d", name: "Yaesu FT-450D", maker: "Yaesu", proto: "yaesu", checked: "field",
    tested: ["Connecting and reading the frequency", "Switching to transmit and back"],
    untested: ["Automatic mode switching", "ALC, power and SWR meters"],
    serial: { bauds: [4800, 9600, 19200, 38400], baud: 4800, stop: 2 },
    cmd: { pttOn: "TX1;", pttOff: "TX0;", readFreq: "FA;", setFreq: "FA{f8};", readMode: "MD0;", setMode: "MD0{m};", smeter: "SM0;",
           meters: { alc: "RM4;", po: "RM5;", swr: "RM6;" } },
    reply: { freq: "^FA(\\d{7,9});$", mode: "^MD0([0-9A-D]);$", smeter: "^SM0(\\d{3});$", meter: "^RM([456])(\\d{3});$", meterKeys: { "4": "alc", "5": "po", "6": "swr" } },
    caps: { cat: true, tune: true, mode: true, smeter: true, meters: true, send: true },
    range: [30000, 56000000], lsbModes: ["1", "6", "7", "8"],
    modeButtons: [["CW", "3"], ["USB", "2"], ["LSB", "1"]],
    modes: { "1": "LSB", "2": "USB", "3": "CW", "4": "FM", "5": "AM", "6": "DATA-L", "7": "CW-R", "8": "USER-L", "9": "DATA-U", "B": "FM-N", "C": "USER-U" },
    modeCw: "3", dataDefault: "C",
    dataModes: [["C", "Data upper sideband (USER-U)"], ["2", "Upper sideband (USB)"]],
    notes: [
      "Set the menu item D TYPE (data mode) to USER-U.",
      "Leave DIG VOX off. The app keys the radio through the serial cable.",
      "Set CATRATE to the same speed as the Serial speed here.",
      "Use VFO A."
    ],
    audio: "The DATA jack has a fixed input level of about 60 mV with no adjustment. Turn your computer's volume for the USB audio device well down, then use Send level."
  },
  {
    id: "ft891", name: "Yaesu FT-891", maker: "Yaesu", proto: "yaesu", checked: "guess",
    tested: [], untested: ["Everything. These commands are copied from the closely related FT-991 family and have not been checked against the FT-891's own manual."],
    serial: { bauds: [4800, 9600, 19200, 38400], baud: 4800, stop: 1 },
    cmd: { pttOn: "TX1;", pttOff: "TX0;", readFreq: "FA;", setFreq: "FA{f9};", readMode: "MD0;", setMode: "MD0{m};", smeter: "SM0;",
           meters: { alc: "RM4;", po: "RM5;", swr: "RM6;" } },
    caps: { cat: true, tune: true, mode: true, smeter: true, meters: true, send: true },
    range: [30000, 56000000], lsbModes: ["1", "6", "7", "8"],
    modeButtons: [["CW", "3"], ["USB", "2"], ["LSB", "1"]],
    reply: { freq: "^FA(\\d{7,9});$", mode: "^MD0([0-9A-E]);$", smeter: "^SM0(\\d{3})\\d*;$", meter: "^RM([456])(\\d{3})\\d*;$", meterKeys: { "4": "alc", "5": "po", "6": "swr" } },
    modes: { "1": "LSB", "2": "USB", "3": "CW-U", "4": "FM", "5": "AM", "6": "RTTY-L", "7": "CW-L", "8": "DATA-L", "9": "RTTY-U", "A": "DATA-FM", "B": "FM-N", "C": "DATA-U", "D": "AM-N" },
    modeCw: "3", dataDefault: "C",
    dataModes: [["C", "Data upper sideband (DATA-U)"], ["2", "Upper sideband (USB)"]],
    notes: [
      "Check the radio's CAT RATE menu and set the Serial speed here to match.",
      "Set the radio's data input to the USB audio device (see its manual's DATA operation section).",
      "The FT-891 also has a PC KEYING menu item (07-12) that lets software key CW directly. Ask me about using that."
    ],
    audio: "Set your computer's volume for the USB audio device low, then use Send level."
  },
  {
    id: "ft991a", name: "Yaesu FT-991A", maker: "Yaesu", proto: "yaesu", checked: "guess",
    tested: [], untested: ["Everything. These commands are copied from the FT-991 manual's mode table and have not been checked on a real radio."],
    serial: { bauds: [4800, 9600, 19200, 38400], baud: 38400, stop: 1 },
    cmd: { pttOn: "TX1;", pttOff: "TX0;", readFreq: "FA;", setFreq: "FA{f9};", readMode: "MD0;", setMode: "MD0{m};", smeter: "SM0;",
           meters: { alc: "RM4;", po: "RM5;", swr: "RM6;" } },
    caps: { cat: true, tune: true, mode: true, smeter: true, meters: true, send: true },
    range: [30000, 56000000], lsbModes: ["1", "6", "7", "8"],
    modeButtons: [["CW", "3"], ["USB", "2"], ["LSB", "1"]],
    reply: { freq: "^FA(\\d{7,9});$", mode: "^MD0([0-9A-E]);$", smeter: "^SM0(\\d{3})\\d*;$", meter: "^RM([456])(\\d{3})\\d*;$", meterKeys: { "4": "alc", "5": "po", "6": "swr" } },
    modes: { "1": "LSB", "2": "USB", "3": "CW-U", "4": "FM", "5": "AM", "6": "RTTY-L", "7": "CW-L", "8": "DATA-L", "9": "RTTY-U", "A": "DATA-FM", "B": "FM-N", "C": "DATA-U", "D": "AM-N", "E": "C4FM" },
    modeCw: "3", dataDefault: "C",
    dataModes: [["C", "Data upper sideband (DATA-U)"], ["2", "Upper sideband (USB)"]],
    notes: ["Set the Serial speed to match the radio's CAT RATE menu.", "Set the radio's data input to the USB audio device."],
    audio: "Set your computer's volume for the USB audio device low, then use Send level."
  }
];
window.RADIOS.push(
  {
    id: "pixie", name: "Pixie (home-built, crystal controlled)", maker: "Home-built", proto: "fixed", checked: "none",
    tested: ["Listening: waterfall and decoder through your USB sound card"],
    untested: ["Sending from the app. It needs a small keying interface that is not built yet."],
    fixed: { freq: 7050000 },
    serial: null, cmd: null, reply: null, modes: {}, modeCw: "", dataModes: [], dataDefault: "",
    caps: { cat: false, tune: false, mode: false, smeter: false, meters: false, send: false },
    capNotes: [
      "A Pixie's frequency is set by its crystal, so the dial, band buttons, mode buttons and tap-to-tune are switched off.",
      "It has no serial port, so there is nothing to connect and no meters to read.",
      "Sending from the app needs a small keying interface (planned). Use your straight key for now.",
      "Listening works. Tap Start listening for the waterfall and the decoder."
    ],
    notes: [
      "Set Crystal frequency in Radio and audio settings to match your crystal.",
      "A Pixie's receiver is direct conversion: a tone can come from a station above or below your crystal frequency. The line under the waterfall shows both."
    ],
    audio: "The Pixie's headphone jack goes to your USB sound card's input. Use Input gain to set the level."
  }
);
window.RADIO_BY_ID = function (id) { var l = window.RADIOS, i; for (i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return l[0]; };

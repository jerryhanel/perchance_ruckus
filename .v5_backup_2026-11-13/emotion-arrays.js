const FACE_EMOTIONS_CORE = {
  // CORE STATES (no emotion intensity)
  normal: 'just-be.mp4',
  thinking: 'thinking.mp4',
  waveform: 'waveform.mp4',
};

const FACE_EMOTIONS_CONVERSATION = [
  'talk-with-eyes-1.mp4', 'talk-with-eyes-2.mp4', 'talk-with-eyes-3.mp4',
  'talk-with-eyes-4.mp4', 'talk-with-eyes-5.mp4', 'talk-with-eyes-6.mp4',
  'talk-with-eyes-7.mp4', 'talk-with-eyes-8.mp4', 'talk-with-eyes-9.mp4',
  'talk-with-eyes-10.mp4', 'talk-with-eyes-11.mp4', 'talk-with-eyes-12.mp4',
  'talk-with-eyes-13.mp4', 'talk-with-eyes-14.mp4', 'talk-with-eyes-15.mp4',
  'talk-with-eyes-16.mp4', 'talk-with-eyes-17.mp4', 'talk-with-eyes-18.mp4',
  'talk-with-eyes-19.mp4', 'talk-with-eyes-20.mp4'
];

const FACE_EMOTIONS = {
  // EMOTIONS WITH LOW/MED/HIGH INTENSITY (only files that exist)
  happy: {
    low: ['left-wink.mp4', 'right-wink.mp4'],
    med: ['happy-sparkles.mp4', 'giggle.mp4'],
    high: ['bliss.mp4', 'laugh.mp4', 'belly-laugh.mp4']
  },

  sad: {
    low: ['sad-2.mp4', 'sad-3.mp4', 'look-down.mp4'],
    med: ['sad.mp4', 'crying.mp4'],
    high: ['sad.mp4']
  },

  excited: {
    low: ['happy-sparkles.mp4'],
    med: ['laugh.mp4', 'giggle.mp4', 'yes.mp4'],
    high: ['bliss.mp4']
  },

  confused: {
    low: ['question.mp4', 'small-question.mp4', 'tilt-question.mp4'],
    med: ['maybe-left.mp4', 'maybe-right.mp4'],
    high: ['dizzy.mp4']
  },

  angry: {
    low: ['frustrated.mp4', 'side-eye.mp4', 'meditate.mp4'],
    med: ['frustrated.mp4', 'angry.mp4', 'glare.mp4', 'glare-2.mp4', 'glare-3.mp4'],
    high: ['angry.mp4', 'fire-eyes.mp4']
  },

  embarrassed: {
    low: ['embarrased-2.mp4', 'embarrassed-3.mp4'],
    med: ['embarrassed.mp4', 'sigh.mp4'],
    high: ['d-oh.mp4']
  },

  surprise: {
    low: ['question.mp4', 'small-question.mp4', 'what.mp4'],
    med: ['surprise.mp4', 'shocked-into-silence.mp4', 'big-what.mp4'],
    high: ['shocked-into-silence.mp4', 'surprise-2.mp4']
  },

  researching: {
    low: ['conversation-respond.mp4', 'newspaper-0069.mp4'],
    med: ['ai.mp4', 'focused-typing-0075.mp4'],
    high: ['ai-scan.mp4']
  },

  alerted: {
    low: ['alarm.mp4', 'question.mp4', 'what.mp4'],
    med: ['alarm.mp4'],
    high: ['high-alerted.mp4', 'shocked-into-silence.mp4', 'scared.mp4']
  },

  agree: {
    low: ['maybe-left.mp4', 'maybe-right.mp4'],
    med: ['yes.mp4'],
    high: ['yes.mp4']
  },

  disagree: {
    low: ['maybe-left.mp4', 'maybe-right.mp4', 'sigh.mp4'],
    med: ['no.mp4'],
    high: ['no.mp4', 'big-no.mp4']
  }
};

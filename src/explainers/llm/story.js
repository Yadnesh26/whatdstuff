export default {
  angle:
    'A chatbot is a file of numbers that nobody wrote. It runs once for every word it says, and everything it seems to know got squeezed into those numbers by guessing the next word, trillions of times.',
  stat: 'Llama 3 70B: 70 billion numbers, 140 GB, tuned by guessing the next token through more than 15 trillion tokens of text.',
  button: 'One file. One word at a time.',
  who: 'Anyone who chats with an AI every day and pictures a database of facts, or a person typing, on the other end.',
  beats: [
    {
      idea: 'Your message goes to a server box, and the reply streams back one piece at a time.',
      visuals: [
        'a sealed 8-GPU server node on a plinth, a fiber cable plugged into its front',
        'light pulses going in along the cable, and one word coming back per pulse',
      ],
    },
    {
      idea: 'Inside there is no database and no rules, just GPUs holding one huge file of numbers.',
      visuals: [
        'the lid lifting off to show 8 GPU modules with memory stacks around each chip',
        'a lattice of glowing number cells rising out of the GPU memory: the weights, split across all 8',
      ],
    },
    {
      idea: 'The text is chopped into tokens, and each token becomes a long list of numbers.',
      visuals: ['the message splitting into token chips', 'a tall column of cells growing under each chip'],
    },
    {
      idea: 'The columns climb through 80 identical layers; in each, every token looks back at the earlier ones and blends in what matters.',
      visuals: [
        'a stack of 80 thin layer slabs above the GPUs',
        'token columns rising through the stack',
        'attention beams on one slab, thickest from the newest token to the word it depends on',
      ],
    },
    {
      idea: 'The top of the last column is scored against every token in the vocabulary, one is picked and appended, and the whole thing runs again.',
      visuals: [
        'a bar chart of candidate next tokens with one winner',
        'the winner joining the reply, then the whole conversation feeding back in',
      ],
    },
    {
      idea: 'Nobody set those numbers: training shows the model real text, it guesses the next token, and every wrong guess nudges all the numbers slightly.',
      visuals: [
        'a strip of real text with the next token hidden',
        'a wrong guess flashing red, then a ripple of tiny changes running through the whole weight lattice',
        'an error curve on the chassis display falling over time',
      ],
    },
    {
      idea: 'Doing that for 15 trillion tokens takes a building full of these boxes running for weeks.',
      visuals: [
        'the camera pulling back as the single node becomes one of rows of identical racks',
        'pulses sweeping across the whole hall in sync',
      ],
    },
    {
      idea: 'A pretrained model only continues documents; a second round of training on example chats and people picking the better answer turns it into an assistant.',
      visuals: [
        'two candidate answers side by side, one marked as the better one by a person',
        'a smaller nudge ripple through the same lattice',
      ],
    },
    {
      idea: 'Close it up: one file of numbers, run once per token.',
      visuals: ['the sealed node again, pulses streaming in and words streaming out fast'],
    },
  ],
};

/* 英语单词闪练卡 · 课文原句（沪教牛津 2024 九上）
 * 真源：本文件。units[单元ID].words[词条] = [课文原句, 出处]。
 * 由 .scratch/enbit 的采集脚本从教材课文（Reading / Section 4）转写生成后人工校订：
 * 只收录教材原文，未改词；个别幻灯片转写丢失的标点已补回（见任务卡）。
 * 没有可靠原句的词条不写 —— 卡片会回退到「用法例句」，不许编造。
 * 改完跑：node 英语/题库工具/extract-vocab.mjs && node 工具/trainer/build.mjs 英语单词
 */
var EW_TEXTBOOK = {
  v: 1,
  source: '沪教牛津（2024）九年级上册',
  units: {
    "hb9a.unit1": {
      name: "Unit 1 Great people",
      words: {
      "old-fashioned": ["Wang learnt more and more about astronomy and mathematics, even though the language in the science books was very old-fashioned and difficult to understand.", "Reading"],
      "classical": ["He changed many traditional forms of Western classical music.", "Section 1 Reading"],
      "ordinary": ["She explained it in a simple way so that ordinary people could understand.", "Reading"],
      "lamp": ["It was made up of a round table representing the Earth, a lamp as the Sun, and a round mirror as the Moon.", "Reading"],
      "poet": ["In addition to her achievements in mathematics and astronomy, Wang Zhenyi was an excellent poet, and she wrote about unusually modern topics.", "Reading"],
      "convinced": ["It’s made to believe, / Women are the same as Men; / Are you not convinced, / Daughters can also be heroic", "Reading"],
      "philosopher": ["He was an educator and philosopher.", "Listening"],
      "judgement": ["Sometimes we need to make a judgement or an evaluation of people or things around us.", "Section 3 Speaking"],
      "evaluation": ["Sometimes we need to make a judgement or an evaluation of people or things around us.", "Section 3 Speaking"],
      "consider": ["He is considered to be the greatest scientist of the 20th century.", "Listening"],
      "significant": ["A significant milestone in his life was when he performed the first successful liver operation in China.", "Section 3 Writing"],
      "milestone": ["A significant milestone in his life was when he performed the first successful liver operation in China.", "Section 3 Writing"],
      "manage": ["Through over 70 years of hard work, he managed to treat more than 16,000 patients.", "Section 3 Writing"],
      "impact": ["The impact of his contributions can still be seen in the medical world today.", "Section 3 Writing"],
      "truth": ["To Chen, \"the taste of truth is so sweet\"!", "Focusing on culture"],
      "concentrated": ["It is said that he was so concentrated on translating The Communist Manifesto that he didn't realize he was eating ink!", "Focusing on culture"],
      "belief": ["His strong belief in Marxism helped him complete the difficult translation work.", "Focusing on culture"],
      "with something in mind": ["With this in mind, she rewrote the mathematician Mei Wending’s famous book about calculation.", "Reading"],
      "in addition to": ["In addition to her achievements in mathematics and astronomy, Wang Zhenyi was an excellent poet, and she wrote about unusually modern topics.", "Reading"],
      "reach for": ["He felt a bit hungry, so he reached for a zongzi, dipped it in, and then ate it.", "Focusing on culture"],
      "fight for": ["The book inspired many of the early communist pioneers to fight for a better future for the people.", "Focusing on culture"]
      }
    },
    "hb9a.unit3": {
      name: "Unit 3 Family traditions",
      words: {
      "indeed": ["The fish was indeed very large, but it was a bass.", "Reading"],
      "match": ["The father lit a match and looked at his watch.", "Reading"],
      "shame": ["It was a shame to let go of the fish, but Jim understood what he had to do.", "Reading"],
      "remove": ["He slowly removed the hook from the mouth of the huge fish and lowered it into the black water.", "Reading"],
      "lower": ["He slowly removed the hook from the mouth of the huge fish and lowered it into the black water.", "Reading"],
      "practice": ["It is only the practice of ethics that is difficult.", "Reading"],
      "decision": ["The decision to do right lives fresh in our memory.", "Reading"],
      "cheat": ["It is not about how we had a chance to cheat and took it, but about how we did the right thing and were forever strengthened.", "Reading"],
      "strengthen": ["It is not about how we had a chance to cheat and took it, but about how we did the right thing and were forever strengthened.", "Reading"],
      "fold": ["Then I'll fold all the dry clothes and put them away.", "Listening"],
      "repetition": ["You can use the expressions below to ask for repetition:", "Speaking"],
      "pardon": ["Pardon? / I beg your pardon?", "Speaking"],
      "somehow": ["Fathers seldom say \"I love you\", / Though the feeling's always there, / But somehow those three little words / Are the hardest ones to share.", "Focusing on culture"],
      "awkward": ["He says \"I love you\" haltingly, / With awkward tenderness— / (It's hard to help a four-year-old / Into a party dress!)", "Focusing on culture"],
      "laughter": ["A father's seldom-spoken love / Sounds clearly through the years— / Sometimes in peals of laughter, / Sometimes through happy tears.", "Focusing on culture"],
      "tear": ["A father's seldom-spoken love / Sounds clearly through the years— / Sometimes in peals of laughter, / Sometimes through happy tears.", "Focusing on culture"],
      "with admiration": ["His father watched with admiration as the boy skilfully pulled a fish from the water.", "Reading"],
      "right and wrong": ["For, as his father taught him, ethics are simple matters of right and wrong.", "Reading"],
      "fresh in one's memory": ["The decision to do right lives fresh in our memory.", "Reading"],
      "bed sheet": ["You can change the bed sheets in the bedrooms.", "Listening"]
      }
    },
    "hb9a.unit4": {
      name: "Unit 4 A better me",
      words: {
      "manage": ["As a result, teenagers tend to experience extreme emotions and are generally less able to manage their emotions.", "Cross-curricular connection"],
      "pressure": ["She recognizes that children face new problems in today’s world, such as pressure from study and addiction to computer games, so she does her best to help them deal with these challenges.", "Section 4"],
      "bullying": ["Some teenagers experience bullying, either online or offline.", "Listening"],
      "charge": ["I’m in charge of collecting the homework in my class.", "Reading"],
      "awful": ["Now she doesn’t talk to me any more, and I feel awful whenever I see her.", "Reading"],
      "focus": ["Our school’s Food Festival starts next week, and I wanted to make some nice snacks for my classmates, but Mum told me, “School is more important! You should focus on your homework.”", "Reading"],
      "affect": ["How can I prove to her that having hobbies won’t affect my schoolwork?", "Reading"],
      "hate": ["I’ve just started wearing braces, but I hate them.", "Reading"],
      "embarrassed": ["I feel really embarrassed when I smile or open my mouth.", "Reading"],
      "mad": ["I have to share a room with my seven-year-old sister, and she’s driving me mad!", "Reading"],
      "mess": ["I try to keep our room tidy, but she always messes it up.", "Reading"],
      "radio": ["Ben has encountered a problem, and he calls a radio programme for help.", "Listening (tasks)"],
      "ashamed": ["I felt ashamed of myself because I didn't help him.", "Listening"],
      "respond": ["The school magazine's advice column, Teen to Teen, needs more writers to respond to students' emails.", "Section 3 Writing"],
      "section": ["One very popular section in many newspapers and magazines is the “agony aunt” column.", "Section 4"],
      "newspaper": ["One very popular section in many newspapers and magazines is the “agony aunt” column.", "Section 4"],
      "operate": ["Today, Zhixin Jiejie is more than just an advice column: it now operates a helpline for children, and the column has turned into a magazine.", "Section 4"],
      "helpline": ["Today, Zhixin Jiejie is more than just an advice column: it now operates a helpline for children, and the column has turned into a magazine.", "Section 4"],
      "click": ["Today, good advice is just a click away!", "Section 4"],
      "be in charge of": ["I’m in charge of collecting the homework in my class.", "Reading"],
      "focus on": ["Our school’s Food Festival starts next week, and I wanted to make some nice snacks for my classmates, but Mum told me, “School is more important! You should focus on your homework.”", "Reading"],
      "drive somebody mad": ["I have to share a room with my seven-year-old sister, and she’s driving me mad!", "Reading"],
      "mess something up": ["I try to keep our room tidy, but she always messes it up.", "Reading"],
      "hit it off with somebody": ["What if there is no one that I hit it off with?", "Reading"],
      "fall out with somebody": ["You have fallen out with your best friend.", "Listening (tasks)"],
      "feel ashamed of": ["I felt ashamed of myself because I didn't help him.", "Listening"],
      "advice column": ["Other magazines and newspapers soon started their own advice columns too.", "Section 4"],
      "agony aunt": ["One very popular section in many newspapers and magazines is the “agony aunt” column.", "Section 4"]
      }
    },
    "hb9a.unit2": {
      name: "Unit 2 Great ideas",
      words: {
      "fancy": ["One day in the ancient Greek city of Syracuse, King Hiero asked a crown maker to make him a fancy golden crown.", "Reading"],
      "satisfied": ["At first, he was very satisfied with it.", "Reading"],
      "prince": ["\"It's a nice crown, isn't it?\" he asked his son, the prince. Later, however, he began to doubt whether it was a real golden crown. \"Is it made completely of gold?\" he wondered. He sent it to Archimedes and asked him to find out the truth.", "Reading"],
      "displace": ["\"A crown made completely of gold displaces less water than a crown made of gold and another metal. This crown displaced more water than gold of the same weight, so I know it's definitely not completely made of gold.\"", "Reading"],
      "fool": ["\"The crown maker fooled me, didn't he? What a bad man he is!\" shouted King Hiero. He then sent the crown maker to prison, and he praised Archimedes for his clever discovery.", "Reading"],
      "prison": ["\"The crown maker fooled me, didn't he? What a bad man he is!\" shouted King Hiero. He then sent the crown maker to prison, and he praised Archimedes for his clever discovery.", "Reading"],
      "wire": ["He made a silk kite with a metal wire on top.", "Listening"],
      "prove": ["How did he prove his theory?", "Section 2 Grammar"],
      "hardly": ["I can hardly believe it!", "Section 3 Speaking"],
      "balanced": ["The idea is that we, as humans, should live a simple, peaceful and balanced life, respecting our place in nature.", "Focusing on culture"],
      "reject": ["It is not surprising, therefore, that many of Laozi's famous sayings use nature to get the message across: \"The highest good is like water. Water gives life to the ten thousand things and does not strive. It flows in places men reject and so is like the Dao.\"", "Focusing on culture"],
      "thus": ["We should not try to control things; we should accept what we have and thus allow ourselves to go with the way of nature—that is, to achieve the highest good.", "Focusing on culture"],
      "be satisfied with": ["At first, he was very satisfied with it.", "Reading"],
      "fill... with": ["Archimedes was still thinking about this problem as he filled his bath with water.", "Reading"],
      "run over": ["When he got into the bath, some water ran over.", "Reading"],
      "go straight to": ["Archimedes went straight to the palace to see the king.", "Reading"],
      "lightning rod": ["However, it did lead to one of Franklin's inventions — the lightning rod.", "Listening"],
      "as a whole": ["The central idea in Daodejing is Dao, commonly translated as \"Way\", and the title Daodejing is understood as \"Way of nature as a whole\".", "Focusing on culture"],
      "get something across": ["It is not surprising, therefore, that many of Laozi's famous sayings use nature to get the message across: \"The highest good is like water. Water gives life to the ten thousand things and does not strive. It flows in places men reject and so is like the Dao.\"", "Focusing on culture"]
      }
    },
  }
};

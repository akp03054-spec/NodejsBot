const TelegramBot = require('node-telegram-bot-api');
const { createClient } = require('@supabase/supabase-js');
const axios = require('axios');

// ==========================================
// ⚙️ CONFIGURATION (HARDCODED KEYS)
// ==========================================
// 🚨 Note: Key များကိုလုံခြုံစွာထားပါ။ 
const TELEGRAM_TOKEN = '8247878188:AAFXMBhBndHY2b_Fye8K9YWJEP-lCZ6pFHA';
const SUPABASE_URL = 'https://icvipizqhzsstgdxemii.supabase.co';
const SUPABASE_KEY = 'sb_publishable_dPqMTKCUbpy6MBbIO3a3mw_P4Qw_gae';
const ADMIN_ID = 7588968264; // Admin Telegram ID (Integer)

const SHEET_READ_URL = 'https://opensheet.elk.sh/1XEuXQUG6insH-figsPgVBhh2GTPwU15aN85P2pvQfDE/Sheet1'; // Bonus Code Read JSON
const SHEET_DELETE_URL = 'https://sheetdb.io/api/v1/843g4nd84wptg'; // Bonus Code Delete API
const BOT_USERNAME = 'Special_lottory_bot'; // e.g., t.me/example_bot without @

// Game Constants
const PLAY_COST = 200;
const WIN_REWARD = 1000;
const REGISTER_BONUS = 2000;
const REFERRAL_BONUS = 500;
const MIN_WITHDRAW_THRESHOLD = 5000;

// Initialize Clients
const bot = new TelegramBot(TELEGRAM_TOKEN, { polling: true });
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// Memory Storage
const userStates = new Map(); // { chat_id: { action: '...', data: {} } }
const activeGames = new Map(); // { chat_id: { answer: 5, message_id: 123 } }
const cooldowns = new Map(); // { chat_id: timestamp }

// ==========================================
// 🛠️ HELPER FUNCTIONS
// ==========================================

// Spam Cooldown Check
const checkCooldown = (chatId) => {
    const now = Date.now();
    const last = cooldowns.get(chatId) || 0;
    if (now - last < 2000) return false; // 2 Seconds
    cooldowns.set(chatId, now);
    return true;
};

// Admin Check
const isAdmin = (chatId) => chatId === ADMIN_ID;

// Get User from DB
const getUser = async (id) => {
    const { data, error } = await supabase.from('users').select('*').eq('id', id).single();
    if (error) return null;
    return data;
};

// Update Points
const updatePoints = async (id, pointsToAdd) => {
    const user = await getUser(id);
    if (!user) return false;
    const newPoints = user.points + pointsToAdd;
    await supabase.from('users').update({ points: newPoints }).eq('id', id);
    return newPoints;
};

// Format Number
const formatNum = (num) => new Intl.NumberFormat().format(num);

// Error Reporter
const reportError = (err, context) => {
    console.error(`Error in ${context}:`, err);
    bot.sendMessage(ADMIN_ID, `⚠️ Error in ${context}:\n${err.message || err}`);
};

// ==========================================
// 🎮 COMMAND HANDLERS
// ==========================================

// /start
bot.onText(/\/start(.+)?/, async (msg, match) => {
    const chatId = msg.chat.id;
    if (!checkCooldown(chatId)) return;

    if (isAdmin(chatId)) {
        return bot.sendMessage(chatId, "Welcome to Admin pannel.", {
            reply_markup: {
                keyboard: [[{ text: "/TopUser" }, { text: "/allUser" }]],
                resize_keyboard: true
            }
        });
    }

    try {
        let user = await getUser(chatId);
        const refParam = match[1] ? match[1].trim() : null;

        if (user && user.registered) {
            // Already registered
            const welcomeMsg = `🎉 မဂ်လာပါရှင့် Special One Lottory ကနေကြိုဆိုပါတယ်ရှင်
စတင်ကစားရန် /play ကို နှိပ်ပါ။🚨 အကူအညီလိုပါက /help ကိုနှိပ်ပါ။ 🥰 သူငယ်ချင်းကို ဖိတ်ခေါ် ပြီး 💎Point ယူရန် /invite ကို နှိပ်ပါ။ Code ဖြင့် လက်ဆောင်ရယူရန် /bonus ကိုနှိပ်ပါ။`;
            return bot.sendMessage(chatId, welcomeMsg);
        }

        // Register New User
        const newUser = {
            id: chatId,
            username: msg.from.username || msg.from.first_name,
            points: REGISTER_BONUS,
            registered: true,
            inviter_id: refParam ? parseInt(refParam) : null
        };

        const { error } = await supabase.from('users').insert(newUser);
        
        if (!error) {
             const welcomeMsg = `🎉 မဂ်လာပါရှင့် Special One Lottory ကနေကြိုဆိုပါတယ်ရှင် Account ဖွင့်ခြင်းအတွက် 
💎Point ${REGISTER_BONUS} ရရှိပါတယ်။ 🎮 Game စတင်ကစားရန် /play ကို နှိပ်ပါ။🚨 အကူအညီလိုပါက /help ကိုနှိပ်ပါ။ 🥰 သူငယ်ချင်းကို ဖိတ်ခေါ် ပြီး 💎Point ယူရန် /invite ကို နှိပ်ပါ။Code ဖြင့်လက်ဆောင်ရယူရန် /bonus ကိုနှိပ်ပါ။`;
            bot.sendMessage(chatId, welcomeMsg);

            // Notify Admin
            bot.sendMessage(ADMIN_ID, `🎉 Special One Lottory Game သို့ User တစ်ဦးမှ Account သစ်တစ်ခု ဖွင့်လိုက်ပါတယ်။
👤 Name : ${newUser.username}
🆔 ID : ${chatId}
💎 Current point : ${REGISTER_BONUS}`);

            // Handle Referral Logic
            if (refParam && refParam != chatId) {
                const inviterId = parseInt(refParam);
                const inviter = await getUser(inviterId);
                if (inviter) {
                    await updatePoints(inviterId, REFERRAL_BONUS);
                    bot.sendMessage(inviterId, `သင် 💎 Point ${REFERRAL_BONUS} လက်ခံရရှိပါတယ်။
🎉 Special One Lottory Game သို့ User တစ်ဦးမှသင်၏ link ကိုသုံးပြီး Account သစ်တစ်ခု ဖွင့်လိုက်ပါတယ်။
👤 Name : ${newUser.username}
🆔 ID : ${chatId}`);
                }
            }
        }
    } catch (e) {
        reportError(e, 'Start Command');
    }
});

// /play
bot.onText(/\/play/, async (msg) => {
    const chatId = msg.chat.id;
    if (userStates.has(chatId)) userStates.delete(chatId); // Clear other states

    const user = await getUser(chatId);
    if (!user) return bot.sendMessage(chatId, "🎮 Game စတင်ကစားရန် Account အရင် ဖွင့်ပါ။👤 Account ဖွင့်ရန် /start ကိုနှိပ်ပါ။");

    // Generate Secret
    const timestamp = Date.now();
    const lastDigitTime = parseInt(timestamp.toString().slice(-1));
    const random = Math.floor(Math.random() * 10); // 0-9
    const sum = lastDigitTime + random;
    const answer = parseInt(sum.toString().slice(-1)); // Last digit of sum

    // UI Grid
    const keyboard = [
        [{ text: "1️⃣", callback_data: "ans_1" }, { text: "2️⃣", callback_data: "ans_2" }, { text: "3️⃣", callback_data: "ans_3" }],
        [{ text: "4️⃣", callback_data: "ans_4" }, { text: "5️⃣", callback_data: "ans_5" }, { text: "6️⃣", callback_data: "ans_6" }],
        [{ text: "7️⃣", callback_data: "ans_7" }, { text: "8️⃣", callback_data: "ans_8" }, { text: "9️⃣", callback_data: "ans_9" }],
        [{ text: "❌ပိတ်မယ်", callback_data: "cancel" }, { text: "0️⃣", callback_data: "ans_0" }, { text: "⏩နောက်တစ်ကြိမ်", callback_data: "next" }]
    ];

    bot.sendMessage(chatId, "🎲 Special One lottory ဂဏန်းထွက်လာပါပြီ။🎰 ဘယ်ဂဏန်းဖြစ်မလဲ ခန့်မှန်းပြီး💎 Point တွေရယူလိုက်ပါ။", {
        reply_markup: { inline_keyboard: keyboard }
    }).then(sent => {
        // Store game state in memory
        activeGames.set(chatId, {
            answer: answer,
            msgId: sent.message_id
        });
    });
});

// /invite
bot.onText(/\/invite/, async (msg) => {
    const chatId = msg.chat.id;
    const link = `t.me/${BOT_USERNAME}?start=${chatId}`;
    bot.sendMessage(chatId, `👥သင်ရဲ့ သူငယ်ချင်းများကို ဖိတ်ခေါ်ပြီး 💎Point များရယူလိုက်ပါ။
------------------
${link}
-----------------
🌐 အထက်က Link ကို Copy ယူပြီးဖိတ်ခေါ်နိုင်ပါပြီ。
(🚨Link ကိုတစ်ချက် နှိပ်ရုံနဲ့ Copy ကူးနိုင်ပါတယ်။🚨)`);
});

// /mypoint
bot.onText(/\/mypoint/, async (msg) => {
    const user = await getUser(msg.chat.id);
    if(user) {
        bot.sendMessage(msg.chat.id, `👤 Name: ${user.username}\n🆔 ID - ${user.id}\n💎Point - ${user.points} Point`);
    }
});

// /about
bot.onText(/\/about/, (msg) => {
    bot.sendMessage(msg.chat.id, `🎮 Game ကစားနည်း🎮
၁။ စတင်ကစားရန် /play ကိုနှိပ်ပါ။
၂။ Bot မှ ယခုအချိန် မီလီစက္ကန့် ကိုယူပြီး နောက်ဆုံး တစ်လုံး ကို အဖြေ အဖြစ် မှတ်ထားမည်။
၃။ Button များကိုနှိပ်ပြီးဖြေဆိုရမည်။
၄။ တစ်ကြိမ်ဖြေဆိုရန် 💎 Point ${PLAY_COST} ပေးရမည်။
၅။ အဖြေမှန်ကန်ပါက💎 Point ${WIN_REWARD} ရမည်။`);
});

// /help
bot.onText(/\/help/, (msg) => {
    bot.sendMessage(msg.chat.id, `/play  🎮 Game စတင်ကစားရန်
/mypoint  💎 မိမိရရှိထားသော Point များကိုကြည့်ရန်
/withdraw  💳 ငွေထုတ်ယူရန်
/deposit 💸 ငွေဖြည့်သွင်းရန် 
/invite  👥 သူငယ်ချင်းများကို link ပို့၍ ဖိတ်ခေါ်ပြီး Point  ရယူရန်
/toplist  🏆 ထိပ်ဆုံးရောက်ရှိသောလူများကို ကြည့်ရန်
/bonus 🛍 လက်ဆောင် Point များရယူရန်
/help  🚨အကူအညီ ရယူရန်
/cancel ❌ လက်ရှိအလုပ်ကိုပယ်ဖျက်ရန်
/about  🌐Game ကစားနည်း`);
});

// /cancel
bot.onText(/\/cancel/, (msg) => {
    const chatId = msg.chat.id;
    if (userStates.has(chatId) || activeGames.has(chatId)) {
        userStates.delete(chatId);
        activeGames.delete(chatId);
        bot.sendMessage(chatId, "💬Procress ပယ်ဖျက်ပြီးပါပြီ✅");
    } else {
        bot.sendMessage(chatId, "🚫 process မရှိပါ။");
    }
});

// /toplist
bot.onText(/\/toplist/, async (msg) => {
    const { data: topUsers } = await supabase.from('users').select('username, points').order('points', { ascending: false }).limit(5);
    let msgText = "\n🏆 ထပ်ဆုံးရောက်ရှိ သူများ🏆\n-------------------------------------------------------";
    if(topUsers){
        topUsers.forEach(u => {
            msgText += `\n👤${u.username} - ${u.points} Point💎\n-------------------------------------------------------`;
        });
    }
    bot.sendMessage(msg.chat.id, msgText);
});

// /bonus
bot.onText(/\/bonus/, (msg) => {
    userStates.set(msg.chat.id, { action: 'AWAIT_BONUS_CODE' });
    bot.sendMessage(msg.chat.id, "🛍 Bonus Code ကိုထည့်ပါ။");
});


// ==========================================
// 💳 FINANCIAL LOGIC (Deposit/Withdraw)
// ==========================================

// /deposit
bot.onText(/\/deposit/, async (msg) => {
    const chatId = msg.chat.id;
    bot.sendMessage(chatId, "💵 ငွေဖြည့်လိုသော နည်းကိုရွေးပါ။ 💵", {
        reply_markup: {
            keyboard: [[{ text: "KBZ Pay 💳" }, { text: "Wave Pay 💶" }], [{ text: "Cancle ❌" }]],
            resize_keyboard: true,
            one_time_keyboard: true
        }
    });
    userStates.set(chatId, { action: 'SELECT_DEPOSIT_METHOD' });
});

// /withdraw
bot.onText(/\/withdraw/, async (msg) => {
    const chatId = msg.chat.id;
    const user = await getUser(chatId);

    if (user.points <= MIN_WITHDRAW_THRESHOLD) {
        return bot.sendMessage(chatId, `😢 ဝမ်းနည်းပါတယ်။ Account ထဲမှာ Point 5000 ထက်ကျော်မှ ထုတ်လိုရမှာဖြစ်ပါတယ်။သင့်မှာ လက်ရှိ 💎 ${user.points} Point  သာရှိပါတယ်။`);
    }

    const withdrawableAmount = (user.points - 5000) / 2;
    bot.sendMessage(chatId, "💵 ငွေထုတ်လိုသော နည်းကိုရွေးပါ။ 💵", {
        reply_markup: {
            keyboard: [[{ text: "KBZ Pay 💳" }, { text: "Wave Pay 💶" }], [{ text: "Cancle ❌" }]],
            resize_keyboard: true, one_time_keyboard: true
        }
    });
    userStates.set(chatId, { action: 'SELECT_WITHDRAW_METHOD', maxAmount: withdrawableAmount });
});

// ==========================================
// 📩 MESSAGE HANDLER (Inputs & Photos)
// ==========================================
bot.on('message', async (msg) => {
    const chatId = msg.chat.id;
    const text = msg.text;
    const state = userStates.get(chatId);

    // Filter out commands
    if (text && text.startsWith('/')) return;

    if (!state) return;

    // --- DEPOSIT FLOW ---
    if (state.action === 'SELECT_DEPOSIT_METHOD') {
        if (text && text.includes("Cancle")) return bot.processUpdate({ message: { chat: { id: chatId }, text: '/cancel' } });
        
        const method = (text && text.includes("KBZ")) ? "KBZ Pay" : "Wave Pay";
        userStates.set(chatId, { ...state, action: 'AWAIT_DEPOSIT_AMOUNT', method });
        
        bot.sendMessage(chatId, "💼 ဖြည့်သွင်းလိုသော ပမာဏကိုထည့်ပါ။💼\n(အနည်းဆုံး 1000 ကျပ်)", { reply_markup: { remove_keyboard: true } });
    }
    
    else if (state.action === 'AWAIT_DEPOSIT_AMOUNT') {
        const amount = parseInt(text);
        if (isNaN(amount) || amount < 1000) {
            return bot.sendMessage(chatId, "အနည်းဆုံး 1000 ကျပ်ဖြည့်သွင်းပါ။");
        }
        
        // Show Pay Info
        let reply = "";
        if (state.method === "KBZ Pay") {
            reply = "💳 KBZ Pay\n👤 Account Name : AK Phyoe\n📱 Phone Number : 0987654321";
        } else {
            reply = "💶 Wave Pay\n👤 Account Name : AK Phyoe\n📱 Phone Number : 0987655555";
        }
        
        userStates.set(chatId, { ...state, action: 'AWAIT_DEPOSIT_PHOTO', amount });
        bot.sendMessage(chatId, reply, {
            reply_markup: { inline_keyboard: [[{ text: "📲 ငွေလွှဲပြီးပါပြီ📲", callback_data: "dep_confirm" }]] }
        });
    }
    
    else if (state.action === 'AWAIT_DEPOSIT_PHOTO') {
        // [MODIFIED] Deposit Logic with Transaction ID
        if (!msg.photo) return bot.sendMessage(chatId, "မှန်ကန်သော Screenshot ကို ပေးပို့ပါရှင်");
        
        const fileId = msg.photo[msg.photo.length - 1].file_id;

        // 1. Insert into Database first to get ID
        const { data: txn, error } = await supabase.from('transactions').insert({
            user_id: chatId,
            type: 'deposit',
            amount: state.amount,
            point_amount: state.amount * 2,
            method: state.method,
            status: 'pending'
        }).select().single();

        if (error || !txn) {
            console.error(error);
            return bot.sendMessage(chatId, "System Error: Transaction သိမ်းဆည်း၍မရပါ။");
        }
        
        // 2. Send to Admin with Txn ID
        bot.sendPhoto(ADMIN_ID, fileId, {
            caption: `Special One Lottory မှ အသုံးပြုသူ တစ်ဦးက ငွေလွှဲလိုက်ပါသည်။
👤 Account - @${msg.from.username}
📱 Phone - 0987654321
🆔 ID - ${chatId}
💵 Deposi Type - ${state.method}
💰 Amount - ${state.amount} ကျပ်
🔢 Transaction ID - ${txn.id}`,
            reply_markup: {
                inline_keyboard: [[
                    // Pass ID in callback data
                    { text: "❌Reject", callback_data: `dep_reject_${chatId}_${state.amount}_${txn.id}` },
                    { text: "✅Approve", callback_data: `dep_approve_${chatId}_${state.amount}_${txn.id}` }
                ]]
            }
        });
        
        // 3. Reply to User with Txn ID
        bot.sendMessage(chatId, `✅ ငွေဖြည့်သွင်းရန် တောင်းဆိုမှု ပို့ပြီးပါပြီ။ ⏰ 16နာရီအတွင်း စစ်ဆေးပေးပါမည်။\nအမှတ်စဥ် - ${txn.id}`);
        userStates.delete(chatId);
    }

    // --- WITHDRAW FLOW ---
    else if (state.action === 'SELECT_WITHDRAW_METHOD') {
         if (text && text.includes("Cancle")) return bot.processUpdate({ message: { chat: { id: chatId }, text: '/cancel' } });
         
         const method = (text && text.includes("KBZ")) ? "KBZ Pay" : "Wave Pay";
         bot.sendMessage(chatId, `💼 ထုတ်လိုသော ငွေပမာဏကိုထည့်ပါ။💼\nလက်ရှိ သင်ထုတ်ယူနိုင်သော ငွေပမာဏမှာ ${state.maxAmount} ကျပ်ဖြစ်ပါတယ်။\n( Account ထဲမှာ အနည်းဆုံး Point 5000 ကျန်ရပါမည်။)`, { reply_markup: { remove_keyboard: true } });
         
         userStates.set(chatId, { ...state, action: 'AWAIT_WITHDRAW_AMOUNT', method });
    }

    else if (state.action === 'AWAIT_WITHDRAW_AMOUNT') {
        const amount = parseInt(text);
        if (isNaN(amount) || amount > state.maxAmount) {
            return bot.sendMessage(chatId, `😢ဝမ်းနည်းပါတယ်။ လက်ရှိ သင်ထုတ်နိုင်သော ငွေပမာဏမှာ 💵${state.maxAmount} ကျပ်ဖြစ်ပါတယ်။`);
        }

        // Deduct points immediately (pending state)
        const pointsToDeduct = amount * 2;
        await updatePoints(chatId, -pointsToDeduct);
        
        // Log transaction
        const { data: txn } = await supabase.from('transactions').insert({
            user_id: chatId, type: 'withdraw', amount: amount, point_amount: pointsToDeduct, method: state.method
        }).select().single();

        bot.sendMessage(chatId, `✅ ငွေထုတ်ယူရန် တောင်းဆိုမှု ပို့ပြီးပါပြီ။⏰ 16 နာရီ အတွင်း စစ်ဆေးပေးပါမည်။ အမှတ်စဥ် - ${txn.id}`);
        
        // Notify Admin
         bot.sendMessage(ADMIN_ID, `Special One Lottory မှ အသုံးပြုသူ တစ်ဦးက ငွေထုတ်လိုပါသည်။
👤 Account - @${msg.from.username}
🆔 ID - ${chatId}
💵 Deposi Type - ${state.method}
💰 Amount - ${amount} ကျပ်
Transaction ID: ${txn.id}`, {
            reply_markup: {
                inline_keyboard: [[
                    { text: "❌ Error", callback_data: `wit_error_${chatId}_${amount}_${txn.id}` },
                    { text: "✅ Success", callback_data: `wit_success_${chatId}_${txn.id}` }
                ]]
            }
        });
        userStates.delete(chatId);
    }

    // --- BONUS CODE FLOW ---
    else if (state.action === 'AWAIT_BONUS_CODE') {
        const code = text.trim();
        try {
            // NOTE: This assumes the Sheet API returns JSON array of objects
            const response = await axios.get(SHEET_READ_URL);
            const codes = response.data;
            const validCode = codes.find(c => c.code == code);

            if (validCode) {
                // Delete from sheet (Simulated Axios call)
                await axios.post(SHEET_DELETE_URL, { code: code }); // Adjust based on your API
                await updatePoints(chatId, 100);
                bot.sendMessage(chatId, "🛍 လက်ဆောင် 💎 100 Point ရရှိပါတယ်။");
            } else {
                bot.sendMessage(chatId, "❌ Bouns Code မမှန်ကန်ပါ။ Bonus Code ရယူရန် t.me/mr_AkPhyoe");
            }
        } catch (e) {
            bot.sendMessage(chatId, "❌ System Error checking bonus code.");
            reportError(e, 'Bonus Code');
        }
        userStates.delete(chatId);
    }
});

// ==========================================
// 🖱️ CALLBACK QUERY (Buttons)
// ==========================================
bot.on('callback_query', async (query) => {
    const chatId = query.message.chat.id;
    const data = query.data;

    if (!checkCooldown(chatId) && !isAdmin(chatId)) return;

    // --- GAME LOGIC ---
    if (data.startsWith('ans_') || data === 'cancel' || data === 'next') {
        const game = activeGames.get(chatId);
        if (!game) return bot.answerCallbackQuery(query.id, { text: "Game session expired." });

        if (data === 'cancel') {
             bot.deleteMessage(chatId, query.message.message_id);
             activeGames.delete(chatId);
             return bot.sendMessage(chatId, "💬Procress ပယ်ဖျက်ပြီးပါပြီ✅");
        }

        if (data === 'next') {
            bot.deleteMessage(chatId, query.message.message_id);
            return bot.processUpdate({ message: { chat: { id: chatId }, text: '/play' } });
        }

        // Check Points before checking answer
        const user = await getUser(chatId);
        if (user.points < PLAY_COST) {
            activeGames.delete(chatId);
            bot.deleteMessage(chatId, query.message.message_id);
            return bot.sendMessage(chatId, "😢 ဝမ်းနည်းပါတယ်။ ။ 💎 Point နည်းနေပါသောကြောင့် 🎮 Game ကို ဆက်၍​ ကစားရန် ငွေဖြည့်သွင်းပါ။\n💰ငွေဖြည့်သွင်းရန် /deposit ကို နှိပ်ပါ။");
        }

        // Deduct Points
        await updatePoints(chatId, -PLAY_COST);

        const guess = parseInt(data.split('_')[1]);
        
        if (guess === game.answer) {
            // Correct
            await updatePoints(chatId, WIN_REWARD);
            
            // Remove the clicked button (Edit Keyboard)
            bot.deleteMessage(chatId, query.message.message_id);
            bot.sendMessage(chatId, `🎉 ဂုဏ်ယူပါတယ်။ သင်၏အဖြေမှန်၍💎 Point ${WIN_REWARD} ရရှိပါတယ် ။\n✅ အဖြေမှန်မှာ ${game.answer} ဖြစ်ပါတယ်။`, {
                reply_markup: {
                    inline_keyboard: [
                        [{ text: "⏩နောက်တစ်ကြိမ်", callback_data: "next" }],
                        [{ text: "💎 Point အားလုံးကြည့်ရန်", callback_data: "mypoint" }],
                        [{ text: "💳 ငွေထုတ်ယူရန်", callback_data: "withdraw" }],
                        [{ text: "🏆 ထိပ်ဆုံးလူများကိုကြည့်ရန်", callback_data: "toplist" }]
                    ]
                }
            });
            activeGames.delete(chatId);

        } else {
            // Wrong
            bot.answerCallbackQuery(query.id, { text: "🎲 နံဘတ်မမှန်ကန်သေးပါ။ထပ်မံဖြေဆိုပါ။🎯" });
            
            // Remove the wrong button
            const newKeyboard = query.message.reply_markup.inline_keyboard.map(row => 
                row.filter(btn => btn.callback_data !== data)
            );
            
            bot.editMessageReplyMarkup({ inline_keyboard: newKeyboard }, {
                chat_id: chatId,
                message_id: query.message.message_id
            });
        }
    }

    // --- GAME SHORTCUTS ---
    if(data === 'mypoint') bot.processUpdate({ message: { chat: { id: chatId }, text: '/mypoint' } });
    if(data === 'withdraw') bot.processUpdate({ message: { chat: { id: chatId }, text: '/withdraw' } });
    if(data === 'toplist') bot.processUpdate({ message: { chat: { id: chatId }, text: '/toplist' } });

    // --- DEPOSIT USER ACTION ---
    if (data === 'dep_confirm') {
        bot.sendMessage(chatId, "ငွေလွှဲပြီးကြောင်း Screenshot ပို့ပေးပါ။");
    }

    // --- ADMIN ACTIONS (DEPOSIT) ---
    // [MODIFIED] Deposit Approval with Transaction ID & Status Update
    if (data.startsWith('dep_approve_')) {
        const [_, __, userId, amount, txnId] = data.split('_');
        const points = parseInt(amount) * 2;
        
        // 1. Update Points
        await updatePoints(userId, points);

        // 2. Update Transaction Status
        if(txnId) {
            await supabase.from('transactions').update({ status: 'approved' }).eq('id', txnId);
        }
        
        bot.sendMessage(userId, `🎉 ဂုဏ်ယူပါတယ်။ ငွေဖြည့်သွင်းမှု အောင်မြင်ပါတယ်။\nသင်ရဲ့ 🎮 Game Account ထဲသို့ 💎 Point ${points} ထည့်ပြီးပါပြီ။\nအမှတ်စဥ် - ${txnId}`);
        bot.editMessageCaption(`✅ Approved (Txn: ${txnId})`, { chat_id: ADMIN_ID, message_id: query.message.message_id });
    }

    if (data.startsWith('dep_reject_')) {
        const [_, __, userId, amount, txnId] = data.split('_');

        // Update Transaction Status
        if(txnId) {
            await supabase.from('transactions').update({ status: 'rejected' }).eq('id', txnId);
        }

        bot.sendMessage(userId, `😥 ဝမ်းနည်းပါတယ်။🚫 ငွေဖြည့်သွင်းမှု မအောင်မြင်ပါ။\nတစ်စုံတစ်ခု အမှားအယွင်းဖြစ်ခဲ့သည်။\nအမှတ်စဥ် - ${txnId}`);
        bot.editMessageCaption(`❌ Rejected (Txn: ${txnId})`, { chat_id: ADMIN_ID, message_id: query.message.message_id });
    }

    // --- ADMIN ACTIONS (WITHDRAW) ---
    if (data.startsWith('wit_success_')) {
        const [_, __, userId, txnId] = data.split('_');
        
        // Update Transaction Status
         if(txnId) {
            await supabase.from('transactions').update({ status: 'approved' }).eq('id', txnId);
        }

        bot.sendMessage(userId, `🎉 ဂုဏ်ယူပါတယ်။ ငွေထုတ်ယူမှု အောင်မြင်ပါတယ်။\nသင်ရဲ့ Account ထဲသို့ လွှဲပြီးပါပြီ။ အမှတ်စဥ် - ${txnId}`);
        bot.editMessageText(`✅ Withdraw Success (Txn: ${txnId})`, { chat_id: ADMIN_ID, message_id: query.message.message_id });
    }

    if (data.startsWith('wit_error_')) {
        const [_, __, userId, amount, txnId] = data.split('_');
        // Refund points
        const refundPoints = parseInt(amount) * 2;
        await updatePoints(userId, refundPoints);

        // Update Transaction Status
        if(txnId) {
            await supabase.from('transactions').update({ status: 'rejected' }).eq('id', txnId);
        }
        
        bot.sendMessage(userId, `😥 ဝမ်းနည်းပါတယ်။🚫 ငွေထုတ်ယူမှု မအောင်မြင်ပါ။\nတစ်စုံတစ်ခု အမှားအယွင်းဖြစ်ခဲ့သည်။အမှတ်စဥ်- ${txnId}\nသင်၏ Account သို့💎 ${refundPoints} Point ပြန်ထည့်ပြီးပါပြီ။`);
        bot.editMessageText(`❌ Withdraw Error (Refunded) (Txn: ${txnId})`, { chat_id: ADMIN_ID, message_id: query.message.message_id });
    }

    // --- ADMIN PANEL BUTTONS ---
    if (data === 'admin_all_users') {
        const { count } = await supabase.from('users').select('*', { count: 'exact' });
        bot.sendMessage(ADMIN_ID, `Special One Game ကစားသူစုစုပေါင်း ${count} ယောက်ရှိပါပြီ။`, {
           reply_markup: { inline_keyboard: [[{text: "Top Users", callback_data: "toplist"}]]} 
        });
    }
});

// Admin Command Listeners
bot.onText(/\/allUser/, (msg) => {
    if(!isAdmin(msg.chat.id)) return bot.sendMessage(msg.chat.id, "သင်က Admin တစ်ယောက်ဖြစ်ပါတယ်။"); 
    bot.sendMessage(ADMIN_ID, "Checking Database...", {
        reply_markup: { inline_keyboard: [[{text: "အားလုံးကိုကြည့်ရန်", callback_data: "admin_all_users"}]]}
    });
});

bot.onText(/\/TopUser/, (msg) => {
    if(!isAdmin(msg.chat.id)) return;
    bot.processUpdate({ message: { chat: { id: msg.chat.id }, text: '/toplist' } });
});

console.log('Bot is running...');

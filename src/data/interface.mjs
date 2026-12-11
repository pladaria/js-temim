// Original TEMIM 1.02 interface resource data.
// Regenerate with python3 scripts/extract-interface.py.
// Executable SHA-256: 891c57fc6242a155b865def9c17a2b6d8940ca443d67ae993bd64b66b8cabbb3
export const ORIGINAL_INTERFACE = {
    texts: {
        completedSuffix: ' COMPLETED!',
        totalBonus: 'Total bonus points: ',
        newPassword: 'New Password',
        clickToContinue: '(click button to continue)',
        replay: 'REPLAY',
        advance: 'ADVANCE',
        replayTitle: 'REPLAY SOLUTION',
        advanceQuestion:
            'Do you want to advance to the next puzzle or replay your ' +
            'solution to this puzzle?',
        solvedAllTitle: 'SOLVED ALL PUZZLES',
        solvedAllMessage:
            'Wow!!  INCREDIBLE Job!!!  You have solved all of the ' +
            'puzzles!!  Advance will take you to freeform mode.',
        needPasswordTitle: 'NEED PASSWORD',
        needPassword: 'You need to enter the correct password in order to try this puzzle.',
        invalidScoreTitle: 'SCORE CODE INVALID',
        invalidScore: 'That score code is invalid.  Your score will be set to zero.',
        continue: 'CONTINUE',
        yes: 'YES',
        no: 'NO',
        quitTitle: 'QUIT GAME',
        quitQuestion: 'Are you sure you want to quit the game?',
        restartTitle: 'RESTART LEVEL',
        restartQuestion: 'Are you sure you want to clear all parts and restart this level?',
        freeform: 'FREEFORM MODE',
        freeformQuestion: 'Are you sure you want to enter freeform mode?',
        leaveFreeform: 'LEAVE FREEFORM MODE',
        leaveFreeformQuestion: 'Are you sure you want to leave freeform mode?',
        gravityTitle: "CAN'T CHANGE GRAVITY",
        gravityWarning:
            'You are only allowed to change the gravitational force in ' + 'freeform mode.',
        pressureTitle: "CAN'T CHANGE AIR PRESSURE",
        pressureWarning: 'You are only allowed to change the air pressure in freeform mode.',
        clearBinTitle: 'CLEAR PARTS BIN',
        clearBinQuestion: 'Are you sure you want to clear the parts bin?',
        adjustBin: 'ADJUST PARTS BIN',
        puzzlePrefix: 'PUZZLE ',
        selectPuzzle: 'SELECT PUZZLE',
        password: 'PASSWORD',
        descriptionPlaceholder: '(Click here to enter description)',
        badPasswordTitle: 'BAD PASSWORD',
        badPassword: 'That is not a valid password.',
        about:
            'The even more Incredible Machine\nVersion 1.02\n\nWindows ' +
            'version by Presage Dev.\nProgrammed by Bruce von Kugelgen',
    },
    palette: [
        '#000000',
        '#0000a3',
        '#00a300',
        '#00a3a3',
        '#a30000',
        '#000000',
        '#f3b300',
        '#c3c3c3',
        '#737373',
        '#0000f3',
        '#00f300',
        '#00f3f3',
        '#f30000',
        '#000000',
        '#f3f300',
        '#ffffff',
    ],
    catalog: [
        0, 9, 43, 28, 44, 4, 3, 16, 35, 39, 10, 23, 7, 27, 37, 21, 26, 38, 24, 50, 1, 46, 47, 48, 2,
        8, 14, 5, 13, 40, 30, 25, 29, 18, 19, 36, 45, 22, 17, 11, 12, 42, 6, 15, 31, 51, 52, 53, 54,
        58, 59, 60, 61, 62, 63, 64, 32, 33, 34, 65,
    ],
    menus: [
        {
            label: 'File',
            items: [
                {
                    label: 'New Level...',
                    id: 102,
                    checked: false,
                    disabled: true,
                },
                {
                    label: '',
                    id: 0,
                    checked: false,
                    disabled: false,
                },
                {
                    label: 'Load Machine...',
                    id: 104,
                    checked: false,
                    disabled: true,
                },
                {
                    label: 'Save Machine...',
                    id: 105,
                    checked: false,
                    disabled: true,
                },
                {
                    label: '',
                    id: 0,
                    checked: false,
                    disabled: false,
                },
                {
                    label: 'Exit\bCtrl+X',
                    id: 106,
                    checked: false,
                    disabled: false,
                },
            ],
        },
        {
            label: 'Sound',
            items: [
                {
                    label: 'Sound On\tCtrl+S',
                    id: 301,
                    checked: true,
                    disabled: false,
                },
                {
                    label: 'Music On\tCtrl+M',
                    id: 302,
                    checked: true,
                    disabled: false,
                },
            ],
        },
        {
            label: 'Speed',
            items: [
                {
                    label: 'Faster Rope Update',
                    id: 6011,
                    checked: false,
                    disabled: false,
                },
            ],
        },
        {
            label: 'Help',
            items: [
                {
                    label: 'Help!\tF1',
                    id: 402,
                    checked: false,
                    disabled: false,
                },
                {
                    label: '',
                    id: 0,
                    checked: false,
                    disabled: false,
                },
                {
                    label: 'About TIM...',
                    id: 401,
                    checked: false,
                    disabled: false,
                },
            ],
        },
    ],
    font: {
        pointSize: 7,
        weight: 300,
        quality: 2,
        faceName: '',
    },
};

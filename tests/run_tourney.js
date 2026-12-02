const fs=require('fs'),vm=require('vm');vm.runInThisContext(fs.readFileSync('/home/claude/score/logic.js','utf8')+'\n'+fs.readFileSync(__dirname+'/tourney_body.js','utf8'));

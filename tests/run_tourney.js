const fs=require('fs'),vm=require('vm');vm.runInThisContext(fs.readFileSync(__dirname+'/../logic.js','utf8')+'\n'+fs.readFileSync(__dirname+'/tourney_body.js','utf8'));

package com.careerx.examgrid;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/** Validates authored questions and keeps public content separate from grading information. */
@Component
public class ExamCustomQuestions {
  public static final int MAX_QUESTION_TEXT=64000,MAX_EXAM_TEXT=250000;
  private static final Map<String,String> STARTERS=Map.of(
    "java","import java.io.*;\nimport java.util.*;\n\npublic class Main {\n  public static void main(String[] args) throws Exception {\n    BufferedReader input = new BufferedReader(new InputStreamReader(System.in));\n    // Read standard input, solve the problem, and print the required output.\n  }\n}\n",
    "cpp","#include <iostream>\n#include <vector>\n#include <string>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    // Read from cin and print the required output to cout.\n    return 0;\n}\n",
    "python","import sys\n\ndef solve():\n    # Read from sys.stdin and print the required output.\n    pass\n\nif __name__ == \"__main__\":\n    solve()\n");
  private final ObjectMapper json;
  public ExamCustomQuestions(ObjectMapper json){this.json=json;}
  public record Snapshot(ObjectNode publicData,ObjectNode privateData,int textSize){}
  private static ResponseStatusException bad(String message){return new ResponseStatusException(HttpStatus.BAD_REQUEST,message);}
  private static final class Budget {
    int total;
    String text(String value,String field,int max,boolean required,boolean strip){
      String result=value==null?"":strip?value.strip():value;
      if(required&&result.isBlank())throw bad("Custom question: "+field+" is required.");
      if(result.length()>max)throw bad("Custom question: "+field+" is too long.");
      total+=result.length();if(total>MAX_QUESTION_TEXT)throw bad("A custom question can contain at most 64,000 characters across its statement, solutions and test data.");return result;
    }
  }
  public Snapshot snapshot(String kind,ExamController.CustomQuestion custom){
    if(custom==null||kind==null||!Set.of("MCQ","CODE").contains(kind))throw bad("Choose MCQ or coding and provide its custom definition.");
    var budget=new Budget();var pub=json.createObjectNode();var secret=json.createObjectNode();
    pub.put("title",budget.text(custom.title(),"title",160,true,true));
    pub.put("prompt",budget.text(custom.prompt(),"question text",12000,true,true));
    pub.put("topic",budget.text(custom.topic(),"topic",120,true,true));
    String difficulty=budget.text(custom.difficulty(),"difficulty",6,true,true);
    if(!Set.of("Easy","Medium","Hard").contains(difficulty))throw bad("Choose Easy, Medium or Hard for the custom question difficulty.");pub.put("difficulty",difficulty);
    pub.put("passage",budget.text(custom.passage(),"passage",8000,false,true));
    if("MCQ".equals(kind)){
      if(custom.options()==null||custom.options().size()!=4)throw bad("A custom MCQ needs exactly four answer options.");
      if(custom.correctIndex()==null||custom.correctIndex()<0||custom.correctIndex()>3)throw bad("Select the correct option for the custom MCQ.");
      if(custom.tests()!=null&&!custom.tests().isEmpty()||custom.starters()!=null&&!custom.starters().isEmpty()||custom.checker()!=null||custom.input()!=null&&!custom.input().isBlank()||custom.output()!=null&&!custom.output().isBlank()||custom.constraints()!=null&&!custom.constraints().isEmpty())throw bad("An MCQ cannot include coding test cases or starter code.");
      pub.put("category","Custom");var options=pub.putArray("options");var distinct=new HashSet<String>();
      for(String value:custom.options()){
        String option=budget.text(value,"answer option",2000,true,true);
        if(!distinct.add(option.toLowerCase(Locale.ROOT).replaceAll("\\s+"," ")))throw bad("Custom MCQ answer options must be distinct.");options.add(option);
      }
      secret.put("correctIndex",custom.correctIndex());secret.put("explanation",budget.text(custom.explanation(),"answer explanation",8000,true,true));
    }else{
      if(custom.options()!=null&&!custom.options().isEmpty()||custom.correctIndex()!=null||custom.explanation()!=null&&!custom.explanation().isBlank())throw bad("A coding question cannot include MCQ answer options or an answer key.");
      if(custom.checker()!=null&&!"TOKENS".equals(custom.checker()))throw bad("Custom coding questions currently use the TOKENS checker only.");
      pub.put("input",budget.text(custom.input(),"input format",4000,true,true));pub.put("output",budget.text(custom.output(),"output format",4000,true,true));
      if(custom.constraints()!=null&&custom.constraints().size()>40)throw bad("A custom coding question can have at most 40 constraint lines.");
      var constraints=pub.putArray("constraints");if(custom.constraints()!=null)for(String constraint:custom.constraints())constraints.add(budget.text(constraint,"constraint",500,true,true));
      if(custom.tests()==null||custom.tests().size()<2||custom.tests().size()>20)throw bad("Add between 2 and 20 coding test cases, including a sample and a hidden case.");
      secret.put("checker","TOKENS");var tests=secret.putArray("tests");var examples=pub.putArray("examples");boolean sample=false,hidden=false;
      for(var test:custom.tests()){
        if(test==null||test.input()==null||test.expected()==null)throw bad("Each test case needs input and expected output; an empty string is allowed.");
        String input=budget.text(test.input(),"test input",8000,false,false),expected=budget.text(test.expected(),"expected output",8000,false,false);
        tests.addObject().put("sample",test.sample()).put("input",input).put("expected",expected);
        if(test.sample()){sample=true;examples.addObject().put("input",input).put("output",expected);}else hidden=true;
      }
      if(!sample||!hidden)throw bad("Custom coding questions need at least one sample case and one hidden case.");
      if(custom.starters()!=null&&(custom.starters().size()>3||custom.starters().keySet().stream().anyMatch(key->key==null||!Set.of("java","cpp","python").contains(key))))throw bad("Starter code supports Java, C++ and Python only.");
      var starters=pub.putObject("starters");
      for(String language:List.of("java","cpp","python")){
        String source=custom.starters()!=null&&custom.starters().containsKey(language)?custom.starters().get(language):STARTERS.get(language);
        starters.put(language,budget.text(source,language+" starter code",12000,true,false));
      }
    }
    return new Snapshot(pub,secret,budget.total);
  }
  /** Called only when the creator/admin opens their own management detail, never an attempt. */
  public ObjectNode creatorDefinition(String kind,JsonNode pub,JsonNode secret){
    var result=json.createObjectNode();
    for(String field:List.of("title","prompt","topic","difficulty","passage"))result.set(field,pub.path(field));
    if("MCQ".equals(kind)){result.set("options",pub.path("options"));result.set("correctIndex",secret.path("correctIndex"));result.set("explanation",secret.path("explanation"));}
    else{for(String field:List.of("input","output","constraints","starters"))result.set(field,pub.path(field));result.set("checker",secret.path("checker"));result.set("tests",secret.path("tests"));}
    return result;
  }
}

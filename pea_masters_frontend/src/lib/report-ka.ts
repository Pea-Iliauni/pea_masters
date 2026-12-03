/**
 * Reports in Georgian. The app and the server write statistics in English; here are the Georgian words for everything a
 * report can show. `georgian(names)` gives a function that translates one text: a known word, a name from the data
 * (departments, form items: they have Georgian names of their own), or a sentence that matches one of the rules.
 * What isn't known stays as it is. The wording is kept in this one file so that it can be corrected easily.
 */

const WORDS: Record<string, string> = {
  // Where a variable comes from, what it counts, and how variables are grouped in lists
  "University": "უნივერსიტეტი", "Scores": "ქულები", "Parts": "ნაწილები", "Timing": "ვადები", "Research": "კვლევა",
  "Approved entries, within the form's limits": "დამტკიცებული ჩანაწერები, ფორმის ლიმიტების ფარგლებში", "Set when the form is approved": "დგინდება ფორმის დამტკიცებისას",
  "Every entry sent, approved or not, within the form's limits": "ყველა გაგზავნილი ჩანაწერი, დამტკიცებული თუ არა, ფორმის ლიმიტების ფარგლებში", "Approved entries in this part": "ამ ნაწილის დამტკიცებული ჩანაწერები",
  "Rejected among the entries decided": "უარყოფილების წილი იმ ჩანაწერებში, რომლებზეც გადაწყვეტილება მიღებულია", "From the Web of Science check saved with each entry": "თითოეულ ჩანაწერთან შენახული Web of Science-ის შემოწმებიდან",
  "Web of Science citations at the time of the check": "Web of Science-ის ციტირებები შემოწმების მომენტისთვის", "Publications, datasets and software on the profile": "პუბლიკაციები, მონაცემთა ნაკრებები და პროგრამები პროფილზე",
  "Published in the period's publication years. Missing for people not checked yet, or without a ResearcherID or ORCID": "გამოქვეყნებულია პერიოდის პუბლიკაციის წლებში. აკლია მათ, ვინც ჯერ არ შემოწმებულა ან არ აქვს ResearcherID ან ORCID",
  "Of the documents from the publication years, up to the day they were checked": "პუბლიკაციის წლების დოკუმენტებისა, შემოწმების დღემდე",
  "Of the documents from the publication years only, so it's lower than for a whole career": "მხოლოდ პუბლიკაციის წლების დოკუმენტებისა, ამიტომ მთელი კარიერის ინდექსზე დაბალია",
  "entered by the researcher": "მკვლევრის შეტანილი მონაცემები", "the researcher's profile": "მკვლევრის პროფილი", "recorded by PEA": "PEA-ს ჩანაწერები",
  "Web of Science, only for entries that were checked": "Web of Science, მხოლოდ შემოწმებული ჩანაწერებისთვის", "Web of Science, found by the ResearcherID or ORCID on the researcher's profile": "Web of Science, მკვლევრის პროფილზე მითითებული ResearcherID-ით ან ORCID-ით",
  "university records": "უნივერსიტეტის მონაცემები", "the coordinator's review": "კოორდინატორის შეფასება",
  // Values and measures
  "Score (approved entries)": "ქულა (დამტკიცებული ჩანაწერები)", "Final score": "საბოლოო ქულა", "Points claimed": "მოთხოვნილი ქულები", "Score": "ქულა", "Points": "ქულები",
  "Entries sent": "გაგზავნილი ჩანაწერები", "Entries approved": "დამტკიცებული ჩანაწერები", "Entries rejected": "უარყოფილი ჩანაწერები", "Rejection rate (%)": "უარყოფის წილი (%)", "Rejection rate": "უარყოფის წილი",
  "Days submitted before the deadline": "ვადამდე რამდენი დღით ადრე ჩაბარდა", "Entries indexed in Web of Science": "Web of Science-ში ინდექსირებული ჩანაწერები", "Citations of those entries": "ამ ჩანაწერების ციტირებები",
  "Research outputs in the publication years": "კვლევის შედეგები პუბლიკაციის წლებში", "Faculty": "ფაკულტეტი", "Department": "დეპარტამენტი", "Academic position": "აკადემიური თანამდებობა", "Status": "სტატუსი", "Person": "თანამშრომელი",
  "Meets the total minimum": "აკმაყოფილებს საერთო მინიმუმს", "Meet the total minimum": "აკმაყოფილებს საერთო მინიმუმს", "Meet the total minimum (%)": "აკმაყოფილებს საერთო მინიმუმს (%)",
  "People": "თანამშრომლები", "Submitted forms": "ჩაბარებული ფორმები", "Approved forms": "დამტკიცებული ფორმები", "Approved forms only": "მხოლოდ დამტკიცებული ფორმები", "Every form sent": "ყველა გაგზავნილი ფორმა", "Median score": "ქულის მედიანა", "Average score": "საშუალო ქულა",
  "Median points claimed": "მოთხოვნილი ქულების მედიანა", "Average rejection rate (%)": "უარყოფის საშუალო წილი (%)", "Entries in Web of Science": "ჩანაწერები Web of Science-ში", "Citations": "ციტირებები", "Research outputs": "კვლევის შედეგები",
  "Web of Science documents": "პუბლიკაციები Web of Science-ში", "Web of Science citations": "ციტირებები Web of Science-ში", "Web of Science h-index": "h-ინდექსი Web of Science-ში",
  "Median Web of Science documents": "Web of Science-ის პუბლიკაციების მედიანა", "Median Web of Science citations": "Web of Science-ის ციტირებების მედიანა", "Median Web of Science h-index": "Web of Science-ის h-ინდექსის მედიანა",
  // Categories
  "Not submitted yet": "ჯერ არ ჩაბარებულა", "Waiting for review": "განხილვის მოლოდინში", "Being updated": "მუშავდება", "Returned": "დაბრუნებული", "Approved": "დამტკიცებული", "Yes": "დიახ", "No": "არა", "(none)": "(არ არის)", "Other": "სხვა",
  "Other (small groups)": "სხვა (მცირე ჯგუფები)", "Everyone": "ყველა", "Your researchers": "თქვენი მკვლევრები", "No faculty": "ფაკულტეტის გარეშე", "No department": "დეპარტამენტის გარეშე", "No position": "თანამდებობის გარეშე", "All": "ყველა",
  // Sections and analyses
  "Every value in both periods": "ყველა მნიშვნელობა ორივე პერიოდში", "Forms by status": "ფორმები სტატუსის მიხედვით", "Median points in each part, with each part's minimum": "ქულების მედიანა თითოეულ ნაწილში და ნაწილის მინიმუმი",
  "Items: what people enter, and what gets rejected": "პუნქტები: რას წარადგენენ და რა უარიყოფა", "Items: entries, approvals and rejections": "პუნქტები: ჩანაწერები, დამტკიცებები და უარყოფები", "Scores compared with the department and everyone": "ქულები დეპარტამენტსა და ყველასთან შედარებით", "Share of each row": "თითოეული სტრიქონის წილი", "Every pair": "ყველა წყვილი", "Correlation matrix (Spearman \u03c1)": "კორელაციის მატრიცა (სპირმენის ρ)", "Scatter plots of every pair (scrolls sideways)": "ყველა წყვილის წერტილოვანი დიაგრამა (გადაადგილდება გვერდულად)", "Average of each group": "თითოეული ჯგუფის საშუალო", "Averages": "საშუალოები", "Effects": "ეფექტები", "Errors against expected values": "ცდომილებები მოსალოდნელ მნიშვნელობებთან", "Estimates": "შეფასებები", "Map of people on the two main patterns": "თანამშრომლების რუკა ორი მთავარი კანონზომიერების მიხედვით", "Patterns": "კანონზომიერებები", "People in each combination": "თანამშრომლები თითოეულ კომბინაციაში", "People with a big effect on the result": "თანამშრომლები, რომლებიც შედეგზე ძლიერ მოქმედებს", "Share of the differences in each pattern": "განსხვავებების წილი თითოეულ კანონზომიერებაში", "Who is in each group": "ვინ არის თითოეულ ჯგუფში",
  "The errors": "ცდომილებები", "Map of the groups": "ჯგუფების რუკა", "Profile of each group": "თითოეული ჯგუფის პროფილი", "What each pattern is made of": "რისგან შედგება თითოეული კანონზომიერება",
  "Key figures": "ძირითადი მაჩვენებლები", "Score distribution": "ქულების განაწილება", "Groups compared": "ჯგუფების შედარება", "Parts of the form": "ფორმის ნაწილები", "Where the forms are": "ფორმების მდგომარეობა", "Items": "პუნქტები",
  "Person compared": "თანამშრომლის შედარება", "Person against the department": "თანამშრომელი დეპარტამენტთან შედარებით", "Correlation matrix": "კორელაციის მატრიცა", "What explains a number (regression)": "რა ხსნის მაჩვენებელს (რეგრესია)",
  "Two categories together (two-way ANOVA)": "ორი კატეგორია ერთად (ორფაქტორიანი ANOVA)", "Main patterns (PCA)": "ძირითადი კანონზომიერებები (PCA)", "Similar people (clusters)": "მსგავსი თანამშრომლები (კლასტერები)", "Groups of similar people": "მსგავს თანამშრომელთა ჯგუფები", "Text": "ტექსტი", "another period": "სხვა პერიოდი",
  // Figures
  "Submitted": "ჩაბარებული", "of submitted forms": "ჩაბარებული ფორმებიდან", "People (n)": "თანამშრომლები (n)", "Missing": "აკლია", "Mean": "საშუალო", "Median": "მედიანა", "Mode": "მოდა", "none repeats": "არცერთი არ მეორდება", "Standard deviation": "სტანდარტული გადახრა",
  "Variance": "დისპერსია", "Lowest – highest": "უმცირესი – უდიდესი", "Lowest": "უმცირესი", "Highest": "უდიდესი", "Range": "დიაპაზონი", "Q1 – Q3": "Q1 – Q3", "Coefficient of variation": "ვარიაციის კოეფიციენტი", "Coefficient of variation (%)": "ვარიაციის კოეფიციენტი (%)", "Skewness": "ასიმეტრია",
  "Kurtosis (excess)": "ექსცესი", "Shape": "ფორმა", "Normality": "ნორმალურობა", "roughly symmetric": "დაახლოებით სიმეტრიული", "right-skewed (a long tail of high values)": "მარჯვნივ გადახრილი (მაღალი მნიშვნელობების გრძელი კუდი)", "left-skewed (a long tail of low values)": "მარცხნივ გადახრილი (დაბალი მნიშვნელობების გრძელი კუდი)",
  "Group": "ჯგუფი", "Groups": "ჯგუფები", "n": "n", "SD": "სტ. გადახრა", "Test": "ტესტი", "Statistic": "სტატისტიკა", "Used": "გამოყენებული", "Minimum": "მინიმუმი", "minimum": "მინიმუმი", "Cap": "ზღვარი", "Part": "ნაწილი", "Item": "პუნქტი", "Entries": "ჩანაწერები", "Rejected": "უარყოფილი",
  "Meet the minimum (%)": "აკმაყოფილებს მინიმუმს (%)", "Department median": "დეპარტამენტის მედიანა", "Percentile in department": "პროცენტილი დეპარტამენტში", "Median (everyone)": "მედიანა (ყველა)", "Percentile (everyone)": "პროცენტილი (ყველა)", "Total minimum": "საერთო მინიმუმი",
  "Median points (approved)": "ქულების მედიანა (დამტკიცებული)", "From": "დან", "To": "მდე", "Values": "მნიშვნელობები", "Value": "მნიშვნელობა", "Measure": "მაჩვენებელი", "Outliers": "გამოვარდნილი მნიშვნელობები", "Average": "საშუალო", "Show the numbers": "რიცხვების ნახვა", "Unusual value": "უჩვეულო მნიშვნელობა", "Rule": "წესი", "Category": "კატეგორია",
  "Density": "სიმკვრივე", "People with this or less (%)": "ამდენი ან ნაკლები აქვს (%)", "Share of people (%)": "თანამშრომელთა წილი (%)", "Share of each row (%)": "წილი თითოეულ სტრიქონში (%)", "Expected if normal (standard deviations)": "მოსალოდნელი ნორმალური განაწილებისას (სტანდარტული გადახრები)", "Trend line": "ტრენდის წრფე",
  "Spearman ρ (ranks: any steady trend)": "სპირმენის ρ (რანგები: ნებისმიერი მდგრადი ტრენდი)", "Pearson r (straight-line)": "პირსონის r (წრფივი)", "Kendall τ": "კენდალის τ", "Spearman rho": "სპირმენის ρ", "Spearman ρ": "სპირმენის ρ", "Pearson r": "პირსონის r", "p (corrected)": "p (შესწორებული)", "p corrected": "p (შესწორებული)",
  "Most common": "ყველაზე ხშირი", "Without a value": "მნიშვნელობის გარეშე", "Verdict": "დასკვნა", "Warning": "გაფრთხილება", "Note": "შენიშვნა", "Filter": "ფილტრი",
  // Periods
  "People in both periods": "თანამშრომლები ორივე პერიოდში", "Rose": "გაიზარდა", "Fell": "შემცირდა", "Fell (dashed)": "შემცირდა (წყვეტილი)", "Same": "უცვლელი", "Median before": "მედიანა ადრე", "Median now": "მედიანა ახლა", "Average change": "საშუალო ცვლილება", "Before": "ადრე", "Now": "ახლა", "Change": "ცვლილება",
  "Everyone before": "ყველა ადრე", "Everyone now": "ყველა ახლა", "Every value: medians of the people in both periods, then of everyone in each": "ყველა მაჩვენებელი: ორივე პერიოდში მყოფთა მედიანები, შემდეგ ყველასი თითოეულში",
  "Only people with a value in both periods are tested. With this many values, some would look changed by luck, so the p values in this table are corrected for that.": "ტესტი მხოლოდ მათ მოიცავს, ვისაც მნიშვნელობა ორივე პერიოდში აქვს. ამდენი მაჩვენებლიდან ზოგი შემთხვევითაც შეცვლილად გამოჩნდებოდა, ამიტომ ამ ცხრილის p მნიშვნელობები შესწორებულია.",
  "People in both": "თანამშრომლები ორივეში", "Only before": "მხოლოდ ადრე", "Only now": "მხოლოდ ახლა", "With this value in both": "ეს მნიშვნელობა ორივეში", "Newly meet it": "ახლა აკმაყოფილებს", "No longer meet it": "აღარ აკმაყოფილებს", "Nobody has this value in both periods.": "ეს მნიშვნელობა ორივე პერიოდში არავის აქვს.",
  "At least 3 people with a value in both periods are needed for a test.": "ტესტისთვის საჭიროა მინიმუმ 3 თანამშრომელი, რომელსაც მნიშვნელობა ორივე პერიოდში აქვს.",
  "The two periods use different forms, so their points may not mean the same.": "ორ პერიოდს სხვადასხვა ფორმა აქვს, ამიტომ ქულები შეიძლება ერთსა და იმავეს არ ნიშნავდეს.", "The form changed between the two periods, so part of a change can come from the form itself.": "ფორმა პერიოდებს შორის შეიცვალა, ამიტომ ცვლილების ნაწილი ფორმით შეიძლება აიხსნას.",
  // Notes under charts
  "The dashed line is the part's minimum; the share shown is how many meet it.": "წყვეტილი ხაზი ნაწილის მინიმუმია; ნაჩვენები წილი მათია, ვინც მას აკმაყოფილებს.", "A high rejection rate can mean an item is unclear on the form.": "უარყოფის მაღალი წილი შეიძლება ნიშნავდეს, რომ პუნქტი ფორმაში გაუგებარია.", "The dashed line on each bar is the department median.": "წყვეტილი ხაზი თითოეულ სვეტზე დეპარტამენტის მედიანაა.",
  "No submitted forms in this set yet.": "ჩაბარებული ფორმები ჯერ არ არის.", "Wider means more people there; the line is the median. Groups too small for a shape show dots.": "რაც უფრო განიერია, მით მეტი თანამშრომელია; ხაზი მედიანაა. ძალიან მცირე ჯგუფები წერტილებით ჩანს.", "One dot per person; the line is the median.": "ერთი წერტილი ერთი თანამშრომელია; ხაზი მედიანაა.",
  "Higher means more people have about that value.": "რაც უფრო მაღალია, მით მეტ თანამშრომელს აქვს დაახლოებით ეს მნიშვნელობა.", "People with the same first value are averaged.": "ერთნაირი პირველი მნიშვნელობის მქონეთა საშუალოა.", "Nobody to show here with these filters.": "ამ ფილტრებით საჩვენებელი არავინაა.", "Working it out…": "მიმდინარეობს გამოთვლა…", "This couldn't be worked out.": "გამოთვლა ვერ მოხერხდა.",
  "Choose the Person level and a person above to see this.": "სანახავად ზემოთ აირჩიეთ თანამშრომელი.", "There's nothing to show here at this level.": "ამ დონეზე საჩვენებელი არაფერია.", "No values to describe.": "აღსაწერი მნიშვნელობები არ არის.", "The question: are the two linked? If not, what you see is chance.": "კითხვა: არის თუ არა ეს ორი დაკავშირებული? თუ არა, რასაც ხედავთ, შემთხვევითობაა.",
  "At least 3 different values are needed for a Q–Q plot.": "Q–Q დიაგრამას მინიმუმ 3 განსხვავებული მნიშვნელობა სჭირდება.", "At least 3 different values are needed for a density curve.": "სიმკვრივის მრუდს მინიმუმ 3 განსხვავებული მნიშვნელობა სჭირდება.",
  // Several variables
  "Pair": "წყვილი", "First": "პირველი", "Second": "მეორე", "Variable": "ცვლადი", "Estimate": "შეფასება", "From – to (95%)": "დან – მდე (95%)", "Standardized": "სტანდარტიზებული", "Standardized estimate": "სტანდარტიზებული შეფასება", "Overlap (VIF)": "გადაფარვა (VIF)", "Intercept": "თავისუფალი წევრი", "Effect": "ეფექტი", "Sum of squares": "კვადრატების ჯამი",
  "Partial eta²": "კერძო η²", "Not explained": "აუხსნელი", "Person with a big effect on the result": "თანამშრომელი, რომელიც შედეგზე ძლიერ მოქმედებს", "Cook's distance": "კუკის მანძილი", "Explained without them": "ახსნილი მათ გარეშე", "Mostly from": "ძირითადად", "How many people are in each combination.": "რამდენი თანამშრომელია თითოეულ კომბინაციაში.",
  "The dot is the estimate, the line its 95% range. Hollow dots aren't clearly different from zero.": "წერტილი შეფასებაა, ხაზი მისი 95%-იანი შუალედი. ცარიელი წერტილები ნულისგან მკაფიოდ არ განსხვავდება.", "Lines that aren't parallel: the effect of one category depends on the other.": "არაპარალელური ხაზები: ერთი კატეგორიის ეფექტი მეორეზეა დამოკიდებული.",
  "People close together have similar numbers. An arrow points to where a variable is high. Every variable counts equally, whatever its scale.": "ახლოს მყოფ თანამშრომლებს მსგავსი მაჩვენებლები აქვთ. ისარი იქით მიუთითებს, სადაც ცვლადი მაღალია. ყველა ცვლადი თანაბრად ითვლება, მიუხედავად მასშტაბისა.",
  "Each row and column is a variable; its histogram is on the diagonal.": "თითოეული სტრიქონი და სვეტი ცვლადია; მისი ჰისტოგრამა დიაგონალზეა.", "Share of the differences (%)": "განსხვავებების წილი (%)", "Error (real minus expected)": "ცდომილება (ნამდვილს გამოკლებული მოსალოდნელი)",
  "Red: −1: opposite. Blue: +1: together. Pale: around zero.": "წითელი: −1, საპირისპიროდ. ლურჯი: +1, ერთად. მკრთალი: ნულთან ახლოს.", "Red: −1: goes the other way. Blue: +1: goes the same way. Pale: around zero.": "წითელი: −1, საპირისპირო მიმართულებით. ლურჯი: +1, იმავე მიმართულებით. მკრთალი: ნულთან ახლოს.", "Red: Far below average. Blue: Far above average. Pale: around zero.": "წითელი: საშუალოზე ბევრად დაბალი. ლურჯი: საშუალოზე ბევრად მაღალი. მკრთალი: ნულთან ახლოს.",
  "The errors don't look normal": "ცდომილებები ნორმალურს არ ჰგავს", "A group with one or two people is closer to a list of unusual people than a group.": "ერთ- ან ორკაციანი ჯგუფი უფრო უჩვეულო თანამშრომელთა სიაა, ვიდრე ჯგუფი.",
  "These variables give the value exactly: it's probably calculated from them, so this explains nothing new. The p values mean nothing here.": "ეს ცვლადები მნიშვნელობას ზუსტად იძლევა: სავარაუდოდ, ის მათგან გამოითვლება, ამიტომ ახალს არაფერს ხსნის. p მნიშვნელობებს აქ აზრი არ აქვს.", "It fits these people much better than it predicts new ones, so it's partly fitting chance.": "მოდელი ამ თანამშრომლებს ბევრად უკეთ ერგება, ვიდრე ახლებს წინასწარმეტყველებს, ანუ ნაწილობრივ შემთხვევითობას ერგება.",
  // Tests
  "Welch's t-test": "უელჩის t-ტესტი", "Mann–Whitney U": "მან–უიტნის U", "One-way ANOVA": "ერთფაქტორიანი ANOVA", "Kruskal–Wallis": "კრასკელ–უოლისი", "Chi-square test of independence": "დამოუკიდებლობის ხი-კვადრატ ტესტი", "Fisher's exact test": "ფიშერის ზუსტი ტესტი", "Paired t-test": "წყვილური t-ტესტი", "Wilcoxon signed-rank": "უილკოქსონის ნიშნიანი რანგები", "Wilcoxon signed-rank test": "უილკოქსონის ნიშნიანი რანგების ტესტი", "Shapiro–Wilk": "შაპირო–უილკი",
  "Cohen's d": "კოენის d", "Cohen's d (paired)": "კოენის d (წყვილური)", "η² (eta squared)": "η² (ეტა კვადრატი)", "Cramér's V": "კრამერის V", "negligible": "უმნიშვნელო", "small": "მცირე", "medium": "საშუალო", "large": "დიდი", "leave-one-out": "ერთის გამოკლებით", "very weak": "ძალიან სუსტი", "weak": "სუსტი", "moderate": "ზომიერი", "strong": "ძლიერი", "very strong": "ძალიან ძლიერი", "positive": "დადებითი", "negative": "უარყოფითი",
  "Both need at least two categories to look for a link.": "კავშირის საძებნელად ორივეს მინიმუმ ორი კატეგორია სჭირდება.", "Some combinations are expected fewer than 5 times: the chi-square test is rough here.": "ზოგი კომბინაცია 5-ჯერ ნაკლებადაა მოსალოდნელი: ხი-კვადრატ ტესტი აქ მიახლოებითია.", "At least two groups of two or more people are needed to compare them.": "შესადარებლად საჭიროა ორ ან მეტ თანამშრომლიანი მინიმუმ ორი ჯგუფი.",
  "At least 3 people with both values are needed.": "საჭიროა მინიმუმ 3 თანამშრომელი ორივე მნიშვნელობით.", "One of the two doesn't vary, so there's no relationship to measure.": "ერთ-ერთი არ იცვლება, ამიტომ გასაზომი კავშირი არ არის.",
  // Cover
  "Statistics report": "სტატისტიკური ანგარიში", "PEA statistics report": "PEA-ს სტატისტიკური ანგარიში", "Period": "პერიოდი", "Form": "ფორმა", "Filters": "ფილტრები", "Downloaded": "ჩამოტვირთულია", "Downloaded by": "ჩამოტვირთა", "Reading the figures": "როგორ წავიკითხოთ მაჩვენებლები", "Personnel Evaluation · PEA": "პერსონალის შეფასება · PEA",
  "Only submitted forms have scores; drafts stay private. p < 0.05 is read as unlikely to be chance, and a relationship isn't a cause. Contains personal data: keep it safe and delete it when it's no longer needed.": "ქულა მხოლოდ ჩაბარებულ ფორმებს აქვს; მონახაზები პირადია. p < 0.05 ნიშნავს, რომ შემთხვევითობა ნაკლებ სავარაუდოა; კავშირი მიზეზს არ ნიშნავს. შეიცავს პერსონალურ მონაცემებს: შეინახეთ უსაფრთხოდ და წაშალეთ, როცა საჭირო აღარ იქნება.",
  "Only submitted forms have scores: drafts stay private. Score: approved entries within the form's limits; final score: set when a form is approved.": "ქულა მხოლოდ ჩაბარებულ ფორმებს აქვს: მონახაზები პირადია. ქულა: დამტკიცებული ჩანაწერები ფორმის ზღვრებში; საბოლოო ქულა დგება ფორმის დამტკიცებისას.",
  "Median: the middle value. IQR: the middle half of the values (Q1 to Q3). SD: standard deviation. Skewness above 0: a long tail of high values.": "მედიანა: შუა მნიშვნელობა. IQR: მნიშვნელობების შუა ნახევარი (Q1-დან Q3-მდე). დადებითი ასიმეტრია: მაღალი მნიშვნელობების გრძელი კუდი.",
  "Outliers are flagged by Tukey's rule (beyond 1.5 IQR) or |z| > 3, and never removed.": "გამოვარდნილი მნიშვნელობები მოინიშნება ტიუკის წესით (1.5 IQR-ს მიღმა) ან |z| > 3-ით და არასდროს იშლება.",
  "Tests: Welch's t-test or Mann–Whitney (two groups), ANOVA or Kruskal–Wallis (more), chosen by whether the values look normal; chi-square or Fisher's exact test for two categories. p < 0.05 is read as unlikely to be chance.": "ტესტები: უელჩის t-ტესტი ან მან–უიტნი (ორი ჯგუფი), ANOVA ან კრასკელ–უოლისი (მეტი), იმის მიხედვით, ჰგავს თუ არა მნიშვნელობები ნორმალურს; ორი კატეგორიისთვის ხი-კვადრატი ან ფიშერის ზუსტი ტესტი. p < 0.05 ნიშნავს, რომ შემთხვევითობა ნაკლებ სავარაუდოა.",
  "Comparing periods: the same people before and now (paired t-test or Wilcoxon). Corrected p values allow for testing many values at once (Holm).": "პერიოდების შედარება: იგივე თანამშრომლები ადრე და ახლა (წყვილური t-ტესტი ან უილკოქსონი). შესწორებული p მნიშვნელობები ითვალისწინებს, რომ ბევრი მაჩვენებელი ერთად მოწმდება (ჰოლმი).",
  "Effect sizes (Cohen's d, η², Cramér's V) say how large a difference is; with small groups, a large effect can still be chance.": "ეფექტის ზომა (კოენის d, η², კრამერის V) გვიჩვენებს, რამდენად დიდია განსხვავება; მცირე ჯგუფებში დიდი ეფექტიც შეიძლება შემთხვევითი იყოს.",
  "Several variables: regression explains a number from others; PCA finds the main patterns; clusters are groups of similar people. Fitted to these people only.": "რამდენიმე ცვლადი: რეგრესია ერთ მაჩვენებელს სხვებით ხსნის; PCA პოულობს ძირითად კანონზომიერებებს; კლასტერები მსგავს თანამშრომელთა ჯგუფებია. მორგებულია მხოლოდ ამ თანამშრომლებზე.",
  "A relationship between two values isn't a cause.": "ორ მაჩვენებელს შორის კავშირი მიზეზს არ ნიშნავს.", "A relationship isn't a cause.": "კავშირი მიზეზს არ ნიშნავს.", "This isn't proof of a cause.": "ეს მიზეზის მტკიცებულება არ არის.", "Contains personal data from PEA. Keep it where only the people who need it can open it, and delete it when it's no longer needed.": "შეიცავს პერსონალურ მონაცემებს PEA-დან. შეინახეთ ისე, რომ მხოლოდ საჭირო თანამშრომლებმა შეძლონ გახსნა, და წაშალეთ, როცა საჭირო აღარ იქნება.",
}

type T = (text: string) => string
/** Sentences with something in them. What's in brackets is passed on, to be translated in turn where that makes sense. */
const CHARTS: Record<string, string> = {
  "Histogram": "ჰისტოგრამა", "Box plot": "ყუთის დიაგრამა", "Box plots": "ყუთის დიაგრამები", "Violin plot": "ვიოლინოს დიაგრამა", "Density curve": "სიმკვრივის მრუდი", "Cumulative curve": "კუმულატიური მრუდი",
  "Bars": "სვეტები", "Line chart": "ხაზოვანი დიაგრამა", "Heat map": "სითბური რუკა", "Q–Q plot": "Q–Q დიაგრამა", "Dots": "წერტილები", "Scatter plot": "წერტილოვანი დიაგრამა",
}

const RULES: [RegExp, (m: string[], t: T) => string][] = [
  [/^(.+): distribution$/, (m, t) => `${t(m[1])}: განაწილება`],
  [/^(.+) \((\d+)\)$/, (m, t) => `${t(m[1])} (${m[2]})`],
  [/^((?:\d+(?:\.\d+)+|[IVX]+)) (.+)$/, (m, t) => `${m[1]} ${t(m[2])}`],
  [/^(minimum) (-?[\d.]+)$/, m => `მინიმუმი ${m[2]}`],
  [/^(-?[\d.]+) · (\d+)% meet$/, m => `${m[1]} · ${m[2]}%`],
  [/^· (\d+)% meet$/, m => `· ${m[1]}%`],
  [/^What explains a number \(regression\): (.+)$/, (m, t) => `${WORDS["What explains a number (regression)"]}: ${t(m[1])}`],
  [/^(.+) \(Group (\d+)\)$/, (m, t) => `${t(m[1])} (ჯგუფი ${m[2]})`],
  [/^(.+): (-?[\d.]+) \((-?[\d.]+) to (-?[\d.]+)\)$/, (m, t) => `${t(m[1])}: ${m[2]} (${m[3]} – ${m[4]})`],
  [/^(.+): (-?[\d.]+) to (-?[\d.]+) \(([+-]?[\d.]+)\)$/, (m, t) => `${t(m[1])}: ${m[2]} → ${m[3]} (${m[4]})`],
  [/^Choose (.+)$/, (m, t) => `აირჩიეთ: ${t(m[1])}`],
  [/^log\(1 \+ (.+)\)$/, (m, t) => `log(1 + ${t(m[1])})`],
  [/^(.+) \(standardized\)$/, (m, t) => `${t(m[1])} (სტანდარტიზებული)`],
  [/^(.+) \(bands\)$/, (m, t) => `${t(m[1])} (შუალედები)`],
  [/^(\d+\. )?(-?[\d.]+) to (-?[\d.]+)$/, m => `${m[1] ?? ""}${m[2]} – ${m[3]}`],
  [/^(.+) × (.+)$/, (m, t) => `${t(m[1])} × ${t(m[2])}`],
  [/^(.+) · (.+)$/, (m, t) => `${t(m[1])} · ${t(m[2])}`],
  [/^Meets the minimum of (.+?)( \(%\))?$/, (m, t) => `აკმაყოფილებს მინიმუმს: ${t(m[1])}${m[2] ?? ""}`],
  [/^(Mean|Median): (.+)$/, (m, t) => `${t(m[1])}: ${t(m[2])}`],
  [/^Change in (.+) per person$/, (m, t) => `ცვლილება თითოეული თანამშრომლისთვის: ${t(m[1])}`],
  [/^Change in (.+)$/, (m, t) => `ცვლილება: ${t(m[1])}`],
  // "Department: compared with Physics. Position: compared with Professor."
  [/^(?:.+?: compared with .+?\. )*.+?: compared with .+\.$/, (m, t) => `${m[0].slice(0, -1).split(/\. (?=[^.]+: compared with )/).map(part => { const [a, b] = part.split(": compared with "); return `${t(a)}: შედარებულია, ${t(b)}` }).join(". ")}.`],
  [/^(.+): compared with (.+)$/, (m, t) => `${t(m[1])}: შედარება, ${t(m[2])}`],
  [/^What explains (.+)$/, (m, t) => `რა ხსნის: ${t(m[1])}`],
  [/^(.+) by two categories$/, (m, t) => `${t(m[1])} ორი კატეგორიის მიხედვით`],
  [/^Pattern (\d+)(.*)$/, m => `კანონზომიერება ${m[1]}${m[2]}`],
  [/^Group (\d+)$/, m => `ჯგუფი ${m[1]}`],
  [/^Average \(people\): (.+)$/, (m, t) => `საშუალო (თანამშრომლები): ${t(m[1])}`],
  [/^(.+): expected$/, (m, t) => `${t(m[1])}: მოსალოდნელი`],
  [/^(.+) \(effect size\)$/, (m, t) => `${t(m[1])} (ეფექტის ზომა)`],
  [/^(.+) \(df (\d+)\)$/, (m, t) => `${t(m[1])} (df ${m[2]})`],
  [/^(.+): p (.+?)( \(used\))?$/, (m, t) => `${t(m[1])}: p ${m[2]}${m[3] ? " (გამოყენებული)" : ""}`],
  [/^Shape: (.+)\.$/, (m, t) => `ფორმა: ${t(m[1])}.`],
  [/^(Looks|Does not look) normally distributed \(Shapiro–Wilk, (.+)\)\.$/, m => `${m[1] === "Looks" ? "ჰგავს" : "არ ჰგავს"} ნორმალურ განაწილებას (შაპირო–უილკი, ${m[2]}).`],
  [/^Unusual values \(flagged, not removed\): (.+)\.$/, m => `უჩვეულო მნიშვნელობები (მონიშნულია, არ წაშლილა): ${m[1].replaceAll("leave-one-out", "ერთის გამოკლებით")}.`],
  [/^(\d+) only before, (\d+) only now$/, m => `${m[1]} მხოლოდ ადრე, ${m[2]} მხოლოდ ახლა`],
  [/^(\d+) newly do, (\d+) no longer do(.*)$/, m => `${m[1]} ახლა აკმაყოფილებს, ${m[2]} აღარ${m[3]}`],
  [/^(\d+) people\.$/, m => `${m[1]} თანამშრომელი.`],
  [/^(\d+) people with both values\.$/, m => `${m[1]} თანამშრომელი ორივე მნიშვნელობით.`],
  [/^(\d+) people\. (\d+) left out because a value is missing\.$/, m => `${m[1]} თანამშრომელი. ${m[2]} გამოტოვებულია, რადგან მნიშვნელობა აკლია.`],
  [/^(\d+) people\.(?: (\d+) left out because a value is missing\.)? (\d+) missing values? (?:was|were) filled with the median\.$/, m => `${m[1]} თანამშრომელი.${m[2] ? ` ${m[2]} გამოტოვებულია, რადგან მნიშვნელობა აკლია.` : ""} ${m[3]} გამოტოვებული მნიშვნელობა მედიანით შეივსო.`],
  [/^(\d+) people, (\d+) categories(?:; most common: (.+?))?(?:; (\d+) without a value)?\.(?: Rare \(fewer than 5\): (.+)\.)?$/, (m, t) => `${m[1]} თანამშრომელი, ${m[2]} კატეგორია${m[3] ? `; ყველაზე ხშირი: ${t(m[3])}` : ""}${m[4] ? `; ${m[4]} მნიშვნელობის გარეშე` : ""}.${m[5] ? ` იშვიათი (5-ზე ნაკლები): ${m[5].split(", ").map(t).join(", ")}.` : ""}`],
  [/^(.+) · (.+) · (\d+) entries, (\d+) approved, (\d+) rejected$/, (m, t) => `${t(m[1])} · ${t(m[2])} · ${m[3]} ჩანაწერი, ${m[4]} დამტკიცებული, ${m[5]} უარყოფილი`],
  [/^Percentile: the share of people with this value or less\. The department has (\d+) (?:person|people) in this set(, too few for percentiles to mean much)?\.$/, m => `პროცენტილი: იმ თანამშრომელთა წილი, ვისაც ეს ან ნაკლები მნიშვნელობა აქვს. დეპარტამენტიდან აქ ${m[1]} თანამშრომელია${m[2] ? ", რაც პროცენტილებისთვის ძალიან ცოტაა" : ""}.`],
  [/^Values of (.+) are put into bands, lowest first\.$/, (m, t) => `მნიშვნელობები (${t(m[1])}) შუალედებად არის დაყოფილი, უმცირესიდან.`],
  [/^Rows: (.+?)\.(?: Columns: (.+?)\.)? Values are put into bands, lowest first\.$/, (m, t) => `სტრიქონები: ${t(m[1])}.${m[2] ? ` სვეტები: ${t(m[2])}.` : ""} მნიშვნელობები შუალედებად არის დაყოფილი, უმცირესიდან.`],
  [/^The question: is (.+) linked to a different (.+)\? If not, differences are chance\. (\d+) people\.$/, (m, t) => `კითხვა: განსხვავდება თუ არა „${t(m[2])}“ იმის მიხედვით, რა არის „${t(m[1])}“? თუ არა, განსხვავება შემთხვევითია. ${m[3]} თანამშრომელი.`],
  [/^The question: are the two linked\? If not, what you see is chance\. (\d+) people\.$/, m => `კითხვა: არის თუ არა ეს ორი დაკავშირებული? თუ არა, რასაც ხედავთ, შემთხვევითობაა. ${m[1]} თანამშრომელი.`],
  [/^The first (\d+) of (\d+); the Excel download has them all\.$/, m => `პირველი ${m[1]}, სულ ${m[2]}; Excel-ში ყველაა.`],
  // Verdicts
  [/^The groups (differ|do not clearly differ) \((.+); (.+), chosen because the values (look normal in every group|aren't normal in every group)\)\. Effect size: (.+)\.$/, (m, t) => `ჯგუფები ${m[1] === "differ" ? "განსხვავდება" : "მკაფიოდ არ განსხვავდება"} (${m[2]}; ${t(m[3])}, რადგან მნიშვნელობები ${m[4].startsWith("look") ? "ყველა ჯგუფში ნორმალურს ჰგავს" : "ყველა ჯგუფში ნორმალური არ არის"}). ეფექტის ზომა: ${t(m[5])}.`],
  [/^A (.+) (positive|negative) relationship \(Spearman ρ = (.+?), (p.+?)\): (unlikely to be chance|it could be chance)\. A relationship isn't a cause\.$/, (m, t) => `${t(m[1])} ${t(m[2])} კავშირი (სპირმენის ρ = ${m[3]}, ${m[4]}): ${m[5].startsWith("un") ? "შემთხვევითობა ნაკლებ სავარაუდოა" : "შეიძლება შემთხვევითი იყოს"}. კავშირი მიზეზს არ ნიშნავს.`],
  [/^The two (look linked|do not look linked) \((.+)\)\. Strength: (.+)\.$/, (m, t) => `ეს ორი ${m[1].startsWith("look") ? "დაკავშირებულს ჰგავს" : "დაკავშირებულს არ ჰგავს"} (${m[2]}). სიძლიერე: ${t(m[3])}.`],
  [/^None of the (\d+) people's values changed\.$/, m => `${m[1]} თანამშრომლიდან არცერთის მნიშვნელობა არ შეცვლილა.`],
  [/^(?:No clear change \((.+?)\): differences like these could be chance\.|The values (rose|fell) by ([\d.]+) on average \((.+?)\): unlikely to be chance\.) (Paired t-test|Wilcoxon signed-rank test), chosen because the changes (look normal|don't look normal)\.(?: Effect size: (.+?)\.)?( With fewer than 6 people whose value changed, this test can't rule out chance\.)?$/,
    (m, t) => `${m[1] ? `მკაფიო ცვლილება არ არის (${m[1]}): ასეთი განსხვავება შეიძლება შემთხვევითი იყოს.` : `მნიშვნელობები საშუალოდ ${m[3]}-ით ${m[2] === "rose" ? "გაიზარდა" : "შემცირდა"} (${m[4]}): შემთხვევითობა ნაკლებ სავარაუდოა.`} ${t(m[5])}, რადგან ცვლილებები ${m[6].startsWith("look") ? "ნორმალურს ჰგავს" : "ნორმალურს არ ჰგავს"}.${m[7] ? ` ეფექტის ზომა: ${t(m[7])}.` : ""}${m[8] ? " თუ მნიშვნელობა 6-ზე ნაკლებ თანამშრომელს შეეცვალა, ეს ტესტი შემთხვევითობას ვერ გამორიცხავს." : ""}`],
  [/^(\d+) of (\d+) pairs are related more than chance explains\. The strongest: (.+) and (.+) \(ρ = (.+)\)\. A relationship isn't a cause\.$/, (m, t) => `${m[2]} წყვილიდან ${m[1]} უფრო მეტად არის დაკავშირებული, ვიდრე შემთხვევითობა ახსნიდა. ყველაზე ძლიერად: ${t(m[3])} და ${t(m[4])} (ρ = ${m[5]}). კავშირი მიზეზს არ ნიშნავს.`],
  [/^None of the (\d+) pairs is clearly related\. A relationship isn't a cause\.$/, m => `${m[1]} წყვილიდან მკაფიოდ დაკავშირებული არცერთია. კავშირი მიზეზს არ ნიშნავს.`],
  [/^Together they explain (\d+)% of the differences in (.+?) \((p.+?)\)\. (?:Clearly related, with the others held the same: (.+)\.|None is clearly related on its own\.) This isn't proof of a cause\.$/, (m, t) => `ერთად ისინი ხსნის განსხვავებების ${m[1]}%-ს: ${t(m[2])} (${m[3]}). ${m[4] ? `მკაფიო კავშირი, როცა დანარჩენი უცვლელია: ${m[4].split(", ").map(t).join(", ")}.` : "ცალ-ცალკე მკაფიო კავშირი არცერთს აქვს."} ეს მიზეზის მტკიცებულება არ არის.`],
  [/^Explains (-?\d+)% of the differences \(adjusted (-?\d+)%(?:; for people it hasn't seen, (\d+)%)?\)\.$/, m => `ხსნის განსხვავებების ${m[1]}%-ს (შესწორებული ${m[2]}%${m[3] ? `; ახალი თანამშრომლებისთვის ${m[3]}%` : ""}).`],
  [/^The first (two patterns show|pattern shows) (\d+)% of the differences between people: (.+)\.$/, (m, t) => `პირველი ${m[1].startsWith("two") ? "ორი კანონზომიერება" : "კანონზომიერება"} თანამშრომელთა შორის განსხვავებების ${m[2]}%-ს აჩვენებს: ${m[3].split("; ").map(part => part.replace(/^pattern (\d+) is mostly (.+)$/, (_, n: string, list: string) => `${n} კანონზომიერება ძირითადად არის ${list.split(", ").map(x => (x.endsWith(" (the other way)") ? `${t(x.slice(0, -16))} (საპირისპიროდ)` : t(x))).join(", ")}`)).join("; ")}.`],
  [/^(These people form clear groups|There's some grouping|There are no clear groups: people are spread out, so these are only a rough split) \(silhouette (-?[\d.]+); 1 is perfect\)\. Shown as (\d+) groups(, the number that separates them best)?\.$/, m => `${m[1].startsWith("These") ? "ეს თანამშრომლები მკაფიო ჯგუფებს ქმნიან" : m[1].startsWith("There's") ? "გარკვეული დაჯგუფება ჩანს" : "მკაფიო ჯგუფები არ არის: თანამშრომლები გაფანტულია, ამიტომ ეს მხოლოდ მიახლოებითი დაყოფაა"} (სილუეტი ${m[2]}; 1 იდეალურია). ნაჩვენებია ${m[3]} ჯგუფად${m[4] ? ", რაც მათ საუკეთესოდ აცალკევებს" : ""}.`],
  [/^How well each number of groups separates people: (.+)\.$/, m => `რამდენად კარგად აცალკევებს თანამშრომლებს ჯგუფების თითოეული რაოდენობა: ${m[1].replaceAll(" groups", " ჯგუფი")}.`],
  [/^(.+) (matters|shows no clear difference) \((.+?)\)\. (.+) (matters|shows no clear difference) \((.+?)\)\. (There's no clear sign that one depends on the other|The effect of one depends on the other) \((.+?)\)\.$/, (m, t) => `${t(m[1])} ${m[2] === "matters" ? "მნიშვნელოვანია" : "მკაფიო განსხვავებას არ აჩვენებს"} (${m[3]}). ${t(m[4])} ${m[5] === "matters" ? "მნიშვნელოვანია" : "მკაფიო განსხვავებას არ აჩვენებს"} (${m[6]}). ${m[7].startsWith("There") ? "არ ჩანს, რომ ერთი მეორეზეა დამოკიდებული" : "ერთის ეფექტი მეორეზეა დამოკიდებული"} (${m[8]}).`],
  [/^(.+) and (.+) together$/, (m, t) => `${t(m[1])} და ${t(m[2])} ერთად`],
  // Warnings
  [/^Only (\d+) values: treat these figures with care\.$/, m => `მხოლოდ ${m[1]} მნიშვნელობა: სიფრთხილით გამოიყენეთ.`],
  [/^(.+): only (\d+) (?:person|people)\.$/, (m, t) => `${t(m[1])}: მხოლოდ ${m[2]} თანამშრომელი.`],
  [/^Only (\d+) people: a relationship can look stronger or weaker than it is\.$/, m => `მხოლოდ ${m[1]} თანამშრომელი: კავშირი შეიძლება რეალურზე ძლიერი ან სუსტი ჩანდეს.`],
  [/^Only (\d+) (?:person has|people have) this value in both periods: treat these figures with care\.$/, m => `ეს მნიშვნელობა ორივე პერიოდში მხოლოდ ${m[1]} თანამშრომელს აქვს: სიფრთხილით გამოიყენეთ.`],
  [/^“(.+)” hasn't closed yet, so its figures can still change\.$/, m => `„${m[1]}“ ჯერ არ დასრულებულა, ამიტომ მისი რიცხვები შეიძლება შეიცვალოს.`],
  [/^(.+) is the same for everyone, so it's left out\.$/, (m, t) => `${t(m[1])} ყველასთვის ერთნაირია, ამიტომ გამოტოვებულია.`],
  [/^(.+) repeats the other variables, so it's left out\.$/, (m, t) => `${t(m[1])} სხვა ცვლადებს იმეორებს, ამიტომ გამოტოვებულია.`],
  [/^(.+) and (.+) say almost the same thing \(ρ = (.+)\)\.$/, (m, t) => `${t(m[1])} და ${t(m[2])} თითქმის ერთსა და იმავეს ამბობს (ρ = ${m[3]}).`],
  [/^(\d+) people for (\d+) variables is few: patterns can be chance\.$/, m => `${m[1]} თანამშრომელი ${m[2]} ცვლადისთვის ცოტაა: კანონზომიერება შეიძლება შემთხვევითი იყოს.`],
  [/^(\d+) people for (\d+) estimates is few \(10 for each is a good rule\): treat the result with care\.$/, m => `${m[1]} თანამშრომელი ${m[2]} შეფასებისთვის ცოტაა (კარგია 10 თითოეულზე): შედეგი სიფრთხილით გამოიყენეთ.`],
  [/^The errors don't look normal \((.+)\): the p values are rough\.$/, m => `ცდომილებები ნორმალურს არ ჰგავს (${m[1]}): p მნიშვნელობები მიახლოებითია.`],
  [/^The errors are bigger for some people than others \((.+)\): the p values are rough\.$/, m => `ცდომილება ზოგი თანამშრომლისთვის უფრო დიდია (${m[1]}): p მნიშვნელობები მიახლოებითია.`],
  [/^Some combinations vary much more than others \((.+)\): the p values are rough\.$/, m => `ზოგი კომბინაცია ბევრად უფრო ცვალებადია (${m[1]}): p მნიშვნელობები მიახლოებითია.`],
  [/^These overlap with the others, so their own effects are hard to tell apart: (.+)\.$/, (m, t) => `ესენი სხვებს ფარავს, ამიტომ მათი ცალკე ეფექტი ძნელი გასარჩევია: ${m[1].split(", ").map(t).join(", ")}.`],
  [/^(\d+) of (\d+) combinations have fewer than (\d+) people\.$/, m => `${m[2]} კომბინაციიდან ${m[1]}-ში ${m[3]}-ზე ნაკლები თანამშრომელია.`],
  [/^Only (\d+) people have all these values; (?:with (\d+) things to estimate, )?at least (\d+) are needed\.$/, m => `ყველა ეს მნიშვნელობა მხოლოდ ${m[1]} თანამშრომელს აქვს; საჭიროა მინიმუმ ${m[3]}.`],
  [/^Showing (.+)\.$/, (m, t) => `ნაჩვენებია: ${m[1].split("; ").map(t).join("; ")}.`],
  [/^(.+) by everyone$/, (m, t) => t(m[1])],
  // What a chart shows, for screen readers
  [/^Histogram of (.+) for (\d+) people: median (.+), mean (.+)$/, (m, t) => `ჰისტოგრამა: ${t(m[1])}, ${m[2]} თანამშრომელი, მედიანა ${m[3]}, საშუალო ${m[4]}`],
  [/^(Histogram|Box plots?|Violin plot|Density curve|Cumulative curve|Bars|Line chart|Heat map|Q–Q plot|Dots|Scatter plot) of (.+?)(?: (by|and|against) (?!a normal)(.+?)| in both periods, the same people)?( \(in bands\)|, one per person| against a normal distribution)?$/, (m, t) => `${CHARTS[m[1]]}: ${t(m[2])}${m[4] ? (m[3] === "by" ? ` (${t(m[4])})` : ` და ${t(m[4])}`) : / in both periods/.test(m[0]) ? " ორივე პერიოდში" : ""}`],
  [/^Scatter plots of every pair of (.+)$/, (m, t) => `ყველა წყვილის წერტილოვანი დიაგრამა: ${m[1].split(", ").map(t).join(", ")}`],
  [/^(.+) of each person in both periods$/, (m, t) => `${t(m[1])} თითოეული თანამშრომლისთვის ორივე პერიოდში`],
  [/^Change by (.+)$/, (m, t) => `ცვლილება (${t(m[1])})`],
  [/^Average (.+) by (.+) and (.+)$/, (m, t) => `საშუალო: ${t(m[1])} (${t(m[2])}, ${t(m[3])})`],
  [/^Standardized estimates for (.+)$/, (m, t) => `სტანდარტიზებული შეფასებები: ${t(m[1])}`],
  [/^People by (.+) and (.+)$/, (m, t) => `თანამშრომლები (${t(m[1])}, ${t(m[2])})`],
  [/^(.+): (share of )?people per category$/, (m, t) => `${t(m[1])}: ${m[2] ? "თანამშრომელთა წილი" : "თანამშრომლები"} კატეგორიების მიხედვით`],
  [/^(.+)'s scores, with the department median marked$/, m => `ქულები: ${m[1]}, დეპარტამენტის მედიანის აღნიშვნით`],
  [/^By (faculty|department|position)$/i, m => ({ faculty: "ფაკულტეტების მიხედვით", department: "დეპარტამენტების მიხედვით" })[m[1].toLowerCase()] ?? "თანამდებობების მიხედვით"],
  // "Final score: 2025 and 2026": the periods keep their names
  [/^([^:.]+): ([^:]+) and ([^:]+)$/, (m, t) => `${t(m[1])}: ${t(m[2])} და ${t(m[3])}`],
  // Titles made from fields; last, since they match a lot
  [/^([^:]+): (.+)$/, (m, t) => `${t(m[1])}: ${m[2].split(", ").map(t).join(", ")}`],
]
const PAIRS: [RegExp, (a: string, b: string) => string][] = [[/^(.+) by (.+)$/, (a, b) => `${a} (${b})`], [/^(.+) and (.+)$/, (a, b) => `${a} და ${b}`]]

const lower = new Map(Object.entries(WORDS).map(([en, ka]) => [en.toLowerCase(), ka]))

export function georgian(names: Record<string, string>): T {
  const own = new Map(Object.entries(names).map(([en, ka]) => [en.toLowerCase(), ka]))
  const t: T = text => {
    const trimmed = text.trim()
    if (!/[A-Za-z]/.test(trimmed)) return text
    const found = own.get(trimmed.toLowerCase()) ?? lower.get(trimmed.toLowerCase()) ?? sentence(trimmed)
    return found === trimmed ? text : text.replace(trimmed, () => found)
  }
  const sentence = (text: string): string => {
    for (const [pattern, make] of RULES) {
      const m = pattern.exec(text)
      if (m) return make([...m], t)
    }
    // "X by y", "X and y": only when both sides are known, so a name with "and" in it isn't taken apart
    for (const [pattern, make] of PAIRS) {
      const m = pattern.exec(text)
      if (m && t(m[1]) !== m[1] && t(m[2]) !== m[2]) return make(t(m[1]), t(m[2]))
    }
    return text
  }
  return t
}
